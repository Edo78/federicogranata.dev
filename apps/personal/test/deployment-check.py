#!/usr/bin/env python3
"""Check the Netlify candidate offline; --ready and --live opt into HTTPS probes."""

import argparse
from email.parser import BytesHeaderParser
from html.parser import HTMLParser
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import tomllib
import unittest
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[3]
APEX = "https://federicogranata.dev/"
BLOG = "https://blog.federicogranata.dev/"
WWW = "https://www.federicogranata.dev/"
ABOUT = BLOG + "about-me/"
SLASHLESS = BLOG + "about-me"
DECAP = "https://unpkg.com/decap-cms@3.18.0/dist/decap-cms.js"
IDENTITY = "https://cdn.jsdelivr.net/npm/netlify-identity-widget@1.9.2/build/netlify-identity-widget.js"
COMMON = ("package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", ".nvmrc", "netlify.toml")
REFS = ("CACHED_COMMIT_REF", "COMMIT_REF")
ENVIRONMENT = {"NODE_VERSION": "22", "NETLIFY_USE_PNPM": "true", "PNPM_VERSION": "11.1.3"}


def load_config(path):
    with (ROOT / path).open("rb") as config:
        return tomllib.load(config)


def redirect(source, target, status=301, **settings):
    return {"from": source, "to": target, "status": status, **settings}


class DeploymentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.blog = load_config("netlify.toml")
        cls.personal = load_config("apps/personal/netlify.toml")

    def test_build_targets(self):
        for site, config in (("blog", self.blog), ("personal", self.personal)):
            with self.subTest(site=site):
                build = config["build"]
                self.assertEqual({key: value for key, value in build.items() if key != "ignore"}, {
                    "base": f"apps/{site}", "command": "pnpm run check", "publish": "_site",
                    "environment": ENVIRONMENT,
                })
                self.assertTrue(build["ignore"].strip())
        # This verifies the candidate file, not which file the dashboard selects.
        self.assertEqual(set(self.personal), {"build", "redirects", "headers"})
        self.assertEqual(self.blog["functions"], {
            "directory": "netlify/functions",
            "mastodon-comments": {"included_files": ["src/_data/mastodon.json"]},
        })
        self.assertEqual(self.blog["context"], {
            "production": {"environment": {"CMS_GITHUB_BRANCH": "main"}},
            "cms-oauth": {"environment": {
                "CMS_GITHUB_REPO": "Edo78/federicogranata.dev",
                "CMS_GITHUB_BRANCH": "cms-oauth",
                "CMS_OAUTH_SITE_DOMAIN": "federico-granata.netlify.app",
            }},
            "cms-media-attachments": {"environment": {"CMS_GITHUB_BRANCH": "cms-media-attachments"}},
        })

    def test_redirect_order_and_exact_targets(self):
        legacy = (
            ("lalba-di-una-nuova-era", "opinioni"),
            ("scrivo-non-solo-post", "narrativa"),
            ("domotica-e-come-implementarla", "tecnologia"),
            ("creare-prototipi-e-non-solo", "tecnologia"),
            ("appunti-elettronici", "tecnologia"),
        )
        self.assertEqual(self.blog["redirects"], [
            *(redirect(f"/{slug}/", f"/{category}/{slug}/") for slug, category in legacy),
            redirect("/about-me/", APEX, force=True),
            redirect("/about-me", APEX, force=True),
            redirect("/*", "/404.html", 404),
        ])
        self.assertEqual(self.personal["redirects"], [redirect(WWW + "*", APEX + ":splat", force=True)])

    def test_header_scope(self):
        shared = {
            "X-Content-Type-Options": "nosniff",
            "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
            "X-Frame-Options": "DENY",
        }
        blog_headers = self.blog["headers"]
        self.assertEqual(blog_headers[0], {
            "for": "/admin/taxonomy.json", "values": {"Cache-Control": "no-cache, no-store, must-revalidate"},
        })
        for site, headers in (("blog", blog_headers[1:]), ("personal", self.personal["headers"])):
            with self.subTest(site=site):
                self.assertEqual([rule["for"] for rule in headers], ["/*", "/admin/*"])
                for rule in headers:
                    values = rule["values"]
                    csp = values["Content-Security-Policy"]
                    admin = rule["for"] == "/admin/*"
                    self.assertEqual({k: v for k, v in values.items() if k != "Content-Security-Policy"}, {
                        **shared,
                        "Referrer-Policy": "no-referrer" if site == "personal" and admin else "strict-origin-when-cross-origin",
                    })
                    directives = dict(item.strip().split(maxsplit=1) for item in csp.split(";"))
                    self.assertEqual(directives["default-src"], "'self'")
                    self.assertEqual(directives["object-src"], "'none'")
                    self.assertEqual(directives["frame-ancestors"], "'none'")
                    if not admin:
                        self.assertEqual(directives["script-src"], "'self'")
                        self.assertEqual(directives["style-src"], "'self'")
                    elif site == "personal":
                        self.assertEqual(directives["script-src"].split(), ["'self'", "'unsafe-eval'", IDENTITY, DECAP])
                        self.assertEqual(directives["connect-src"], "'self' blob:")
                    if site == "blog":
                        self.assertEqual(directives["font-src"], "'self'")
                        self.assertEqual(directives["base-uri"], "'self'")
                        self.assertEqual(directives["form-action"], "'self'")
                        if admin:
                            self.assertEqual(directives["script-src"], "'self' 'unsafe-eval' https://unpkg.com")
                            self.assertEqual(directives["style-src"], "'self' 'unsafe-inline'")
                            self.assertEqual(directives["img-src"],
                                             "'self' data: blob: https://raw.githubusercontent.com https://avatars.githubusercontent.com")
                            self.assertEqual(directives["connect-src"],
                                             "'self' blob: https://api.netlify.com https://api.github.com https://raw.githubusercontent.com")
                        else:
                            stats = "https://stats.federicogranata.dev/count"
                            self.assertEqual(directives["img-src"], f"'self' data: {stats}")
                            self.assertEqual(directives["connect-src"], f"'self' {stats}")
                    elif not admin:
                        self.assertEqual(directives["connect-src"], "'none'")
                        self.assertNotRegex(csp, r"https?:|unsafe-|blob:")

    def test_ignore_matrix_from_each_build_base(self):
        with tempfile.TemporaryDirectory(prefix="netlify-ignore-") as temp:
            repo = Path(temp)
            # Do not let parent Git/Bash overrides or user hooks touch the real checkout.
            env = {"PATH": os.environ.get("PATH", os.defpath),
                   "HOME": temp, "XDG_CONFIG_HOME": temp, "GIT_CONFIG_NOSYSTEM": "1", "LC_ALL": "C"}

            def git(*args):
                return subprocess.run(
                    ["git", "-c", "user.name=Netlify fixture", "-c", "user.email=fixture@example.invalid", *args],
                    cwd=repo, env=env, check=True, capture_output=True, text=True, timeout=15,
                ).stdout.strip()

            git("init", "--quiet", "--template=")
            git("commit", "--quiet", "--allow-empty", "-m", "baseline")
            base = git("rev-parse", "HEAD")
            for site in ("blog", "personal"):
                (repo / "apps" / site).mkdir(parents=True, exist_ok=True)

            def isolated_commit(path):
                git("checkout", "--quiet", "--detach", base)
                target = repo / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(path + "\n", encoding="utf-8")
                git("add", "--", path)
                git("commit", "--quiet", "-m", path)
                # Checkout may remove an app directory when its tracked file disappears.
                for site in ("blog", "personal"):
                    (repo / "apps" / site).mkdir(parents=True, exist_ok=True)
                return git("rev-parse", "HEAD")

            blog = isolated_commit("apps/blog/post.md")
            personal = isolated_commit("apps/personal/netlify.toml")
            cases = [
                ("blog only", base, blog, (1, 0)),
                ("personal only (including its config)", base, personal, (0, 1)),
                ("core only", base, isolated_commit("packages/core/index.js"), (1, 1)),
                *((path, base, isolated_commit(path), (1, 1)) for path in COMMON),
                ("irrelevant docs", base, isolated_commit("docs/notes.md"), (0, 0)),
                ("unchanged range", base, base, (0, 0)),
                ("non-ancestor (no scoped changes)", isolated_commit("docs/a.md"),
                 isolated_commit("docs/b.md"), (1, 1)),
            ]
            for label, bad in (("missing", None), ("blank", ""), ("whitespace", "  "),
                               ("unresolvable", "refs/heads/not-present"), ("option-like", "--help")):
                cases.extend(((f"{label} {REFS[0]}", bad, base, (1, 1)),
                              (f"{label} {REFS[1]}", base, bad, (1, 1))))

            for case, old, new, expected in cases:
                current_env = env | {key: value for key, value in zip(REFS, (old, new)) if value is not None}
                for site, config, code in zip(("blog", "personal"), (self.blog, self.personal), expected):
                    with self.subTest(case=case, site=site):
                        build = config["build"]
                        result = subprocess.run(
                            ["bash", "-c", build["ignore"]], cwd=repo / build["base"], env=current_env,
                            capture_output=True, text=True, timeout=15,
                        )
                        outcome = "PASS" if result.returncode == code else "FAIL"
                        print(f"{outcome} {case} / {site}: exit {result.returncode} (expected {code})", flush=True)
                        self.assertEqual(result.returncode, code, result.stderr)

    def test_response_checks_offline(self):
        status, locations, _, body = parse_response(
            b"HTTP/2 103\r\nlink: </css/style.css>\r\n\r\n"
            b"HTTP/2 301\r\nLocation: https://federicogranata.dev/\r\n"
            b"location: https://federicogranata.dev/\r\n\r\nbody"
        )
        self.assertEqual((status, locations, body), (301, [APEX, APEX], b"body"))
        for url in (ABOUT, SLASHLESS, WWW):
            self.assertFalse(redirect_ok("live", url, status, locations))
            self.assertTrue(redirect_ok("live", url, status, [APEX]))
            self.assertFalse(redirect_ok("live", url, status, [APEX.rstrip("/")]))
            self.assertFalse(redirect_ok("ready", url, status, [APEX]))
        self.assertTrue(redirect_ok("ready", ABOUT, 200, []))
        self.assertTrue(redirect_ok("ready", SLASHLESS, 308, [ABOUT]))
        self.assertFalse(redirect_ok("ready", SLASHLESS, 301, ["//blog.federicogranata.dev/about-me/"]))
        self.assertTrue(redirect_ok("ready", WWW, 404, []))
        self.assertFalse(redirect_ok("ready", WWW, 503, []))


def parse_response(content):
    # curl -i/-I emits interim headers before the final status, if any.
    while True:
        block, separator, body = content.partition(b"\r\n\r\n")
        status_line, _, fields = block.partition(b"\r\n")
        match = re.fullmatch(rb"HTTP/[\d.]+ ([1-5]\d\d)(?: [^\r\n]*)?", status_line)
        if not separator or match is None:
            raise ValueError("missing or malformed HTTP response headers")
        status = int(match[1])
        if status >= 200:
            headers = BytesHeaderParser().parsebytes(fields + b"\r\n\r\n")
            if headers.defects:
                raise ValueError("malformed HTTP response headers")
            return status, headers.get_all("Location", []), block, body
        content = body


def name_not_found(host):
    # curl's exit 6 alone also covers resolver failures. Corroborate no-name
    # separately; this is still only a local observation, not authoritative DNS.
    probe = """
import socket
import sys
try:
    socket.getaddrinfo(sys.argv[1], 443, type=socket.SOCK_STREAM)
except socket.gaierror as error:
    sys.exit(0 if error.errno in {socket.EAI_NONAME, getattr(socket, 'EAI_NODATA', None)} else 1)
sys.exit(1)
"""
    try:
        return subprocess.run([sys.executable, "-c", probe, host], timeout=5).returncode == 0
    except subprocess.TimeoutExpired:
        return False


def request(method, url):
    options = ["-I"] if method == "HEAD" else ["-i", "--max-filesize", "4194304"]
    try:
        result = subprocess.run(
            ["curl", "-q", "--silent", "--show-error", "--max-time", "15", *options,
             "--proto", "=https", "--noproxy", "*", url],
            capture_output=True, timeout=17,
        )
    except subprocess.TimeoutExpired:
        return None, "timeout"
    except OSError as error:
        return None, f"curl unavailable: {error}"
    code = result.returncode
    if code == 6 and name_not_found(urlsplit(url).hostname):
        return None, "DNS name-not-found"
    if code:
        category = {6: "DNS resolution failure", 7: "connection failure", 28: "timeout",
                    35: "TLS handshake error", 51: "TLS peer error", 60: "TLS certificate error",
                    63: "response too large", 77: "TLS CA error"}.get(code, "transport error")
        return None, f"{category} (curl {code}): {result.stderr.decode(errors='replace').strip()}"
    try:
        return parse_response(result.stdout), None
    except ValueError as error:
        return None, str(error)


class PageSignals(HTMLParser):
    def __init__(self, body):
        super().__init__()
        self.canonicals = []
        self.scripts = []
        self.feed(body.decode("utf-8", errors="replace"))

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "link" and "canonical" in (attrs.get("rel") or "").lower().split():
            self.canonicals.append(attrs.get("href"))
        if tag == "script":
            self.scripts.append(attrs.get("src"))


def redirect_ok(mode, url, status, locations):
    if mode == "live":
        return status == 301 and locations == [APEX]
    if url == WWW:
        return 200 <= status < 300 or 400 <= status < 500
    if status == 200:
        return True
    return (url == SLASHLESS and status in (301, 302, 307, 308)
            and locations in (["/about-me/"], [ABOUT]))


def observe(method, url):
    response, error = request(method, url)
    if error:
        print(f"{method} {url}: {error}")
    else:
        status, locations, headers, _ = response
        print(f"{method} {url}: {status}; Location={locations!r}")
        if method == "HEAD":
            print(headers.decode("iso-8859-1"))
    return response, error


def hosted_check(mode):
    failed = incomplete = False
    for url in (APEX, APEX + "admin/", BLOG, BLOG + "feed.xml", BLOG + "sitemap.xml"):
        response, _ = observe("GET", url)
        if response is None or response[0] != 200:
            failed = True
            continue
        body = response[3]
        if url == APEX and (PageSignals(body).canonicals != [APEX] or b"KOReader Sync per Obsidian" not in body):
            print("FAIL: apex must include the exact canonical and migrated project")
            failed = True
        if url == APEX + "admin/" and DECAP not in PageSignals(body).scripts:
            print("FAIL: admin must include the pinned Decap script")
            failed = True

    for url in (ABOUT, SLASHLESS, WWW):
        for method in ("GET", "HEAD"):
            response, error = observe(method, url)
            if mode == "ready" and url == WWW and error == "DNS name-not-found":
                print("INCOMPLETE: www requires current authoritative DNS absence and dashboard hold evidence")
                incomplete = True
            elif response is None or not redirect_ok(mode, url, *response[:2]):
                print(f"FAIL: unexpected {mode} result for {method} {url}")
                failed = True
    # Incomplete observations are deliberately not machine-approved.
    return 1 if failed else 2 if incomplete else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--ready", action="store_const", const="ready", dest="mode")
    modes.add_argument("--live", action="store_const", const="live", dest="mode")
    args = parser.parse_args()
    if args.mode:
        return hosted_check(args.mode)
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(DeploymentTests)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    return 0 if result.testsRun and result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main())
