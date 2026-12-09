#!/usr/bin/env python3
"""Sends a one-off announcement e-mail to every player with an address.

Runs ON THE BOX (it reads ops/oracle/.env for the Resend key and the sender,
and asks the postgres container for the recipients). Nothing is sent without
--send; the default is a dry run that prints how many would get it.

  python3 ops/mail/send-announcement.py ops/mail/yule-2026 --subject "..."            # dry run
  python3 ops/mail/send-announcement.py ops/mail/yule-2026 --subject "..." --test ADDR # one copy to ADDR
  python3 ops/mail/send-announcement.py ops/mail/yule-2026 --subject "..." --send      # everyone

The folder holds email.html and email.txt; {{name}} becomes the username.
A log of who was sent what goes to <folder>/sent-<timestamp>.log, so a
second run can skip the addresses already done (--resume).
"""
import argparse
import datetime
import html
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def read_env(path):
    env = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def recipients():
    container = subprocess.check_output(["docker", "ps", "-qf", "name=postgres"], text=True).strip().splitlines()[0]
    sql = (
        'select "Username", "Email" from "PlayerRecords" '
        "where coalesce(\"Email\", '') <> '' order by \"Id\";"
    )
    out = subprocess.check_output(
        ["docker", "exec", container, "psql", "-U", "folkidle", "-d", "folkidle", "-tA", "-F", "\t", "-c", sql], text=True
    )
    rows = []
    seen = set()
    for line in out.splitlines():
        if "\t" not in line:
            continue
        name, email = line.split("\t", 1)
        email = email.strip()
        low = email.lower()
        # Fixtures and placeholders are not people.
        if "@" not in low or low.endswith(".local") or low.endswith("example.com") or low in seen:
            continue
        seen.add(low)
        rows.append((name.strip() or "hráči", email))
    return rows


def send(key, sender, to, subject, html_body, text_body):
    body = json.dumps({"from": sender, "to": [to], "subject": subject, "html": html_body, "text": text_body}).encode()
    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=body,
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json", "User-Agent": "folkidle-announce/1"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read().decode()[:200]
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:200]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("--subject", required=True)
    ap.add_argument("--send", action="store_true")
    ap.add_argument("--test")
    ap.add_argument("--resume", help="a previous sent-*.log: skip the addresses it marks ok")
    a = ap.parse_args()

    env = read_env(os.path.join(REPO, "ops", "oracle", ".env"))
    key, sender = env.get("FOLKIDLE_RESEND_API_KEY"), env.get("FOLKIDLE_MAIL_FROM")
    if not key or not sender:
        sys.exit("FOLKIDLE_RESEND_API_KEY / FOLKIDLE_MAIL_FROM missing in ops/oracle/.env")
    with open(os.path.join(a.folder, "email.html"), encoding="utf-8") as f:
        html_tpl = f.read()
    with open(os.path.join(a.folder, "email.txt"), encoding="utf-8") as f:
        text_tpl = f.read()

    targets = [("Tester", a.test)] if a.test else recipients()
    done = set()
    if a.resume:
        with open(a.resume, encoding="utf-8") as f:
            done = {line.split("\t")[1] for line in f if line.startswith("ok\t")}
    targets = [t for t in targets if t[1] not in done]
    print(f"{len(targets)} recipient(s); sender {sender}; subject {a.subject!r}")
    if not (a.send or a.test):
        print("dry run: nothing sent (add --send, or --test ADDRESS)")
        return

    stamp = datetime.datetime.utcnow().strftime("%Y%m%dT%H%M%SZ")
    log_path = os.path.join(a.folder, f"sent-{stamp}.log")
    ok = 0
    with open(log_path, "w", encoding="utf-8") as log:
        for name, email in targets:
            status, detail = send(
                key, sender, email, a.subject,
                html_tpl.replace("{{name}}", html.escape(name)),
                text_tpl.replace("{{name}}", name),
            )
            good = 200 <= status < 300
            ok += good
            # The address goes to the log on the box only; stdout gets counts.
            log.write(f"{'ok' if good else 'fail'}\t{email}\t{status}\t{detail}\n")
            time.sleep(0.6)  # Resend allows 2 requests a second
    print(f"sent {ok}/{len(targets)}; log {log_path}")


if __name__ == "__main__":
    main()
