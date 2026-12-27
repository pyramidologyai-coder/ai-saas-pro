#!/usr/bin/env python3
"""
Check the live agent templates against the prompt contract.

The agents customers talk to are compiled from sector_templates in the
database, not from the YAML in agents/. Every rule here exists because a
template once broke it (see db/0058_agent_rules_v2.sql), and a migration can
pass every SQL check and still leave a template saying the wrong thing.

Export the templates in the Supabase SQL editor:

    select json_agg(json_build_object('sector_id', sector_id,
                                      'prompt_template', prompt_template)
                    order by sector_id)
    from sector_templates;

Save the single result cell as a file, then:

    python3 scripts/check_templates.py templates.json

Exit codes: 0 every template passes · 1 a rule is broken · 2 bad input.
"""

import json
import re
import sys

# Internal agents serve staff, never customers: no price list, no booking.
INTERNAL = {"hr", "payroll", "finance", "owner"}

# What reseed_agent_template and rebuild_agent fill in. Anything else in
# double braces reaches the model as literal text.
PLACEHOLDERS = {"{{AGENT}}", "{{BUSINESS}}", "{{HOURS}}", "{{PHONE}}", "{{TZ}}",
                "{{SERVICES}}", "{{KNOWLEDGE}}"}

# A template is read on every message. The largest live one was about 5,600
# characters before 0058; well past this the cost shows on every turn.
MAX_CHARS = 8000


def check(sector_id, text):
    """Return a list of broken rules for one template. Empty means it passes."""
    problems = []
    internal = sector_id in INTERNAL

    def need(cond, msg):
        if not cond:
            problems.append(msg)

    need("\r" not in text, "has Windows line endings: replacements matching \\n will miss")
    need(len(text) <= MAX_CHARS, f"{len(text)} characters, over {MAX_CHARS}")

    unknown = set(re.findall(r"\{\{[A-Z_]+\}\}", text)) - PLACEHOLDERS
    need(not unknown, f"unknown placeholders: {sorted(unknown)}")

    # Honest about being an AI (spec constraint 8). The owner assistant never
    # carried the line either way; it only ever talks to the owner.
    need("never say you are an AI" not in text, "tells the agent to deny being an AI")
    if sector_id != "owner":
        need("Never claim to be human" in text,
             "does not tell the agent to admit being an AI when sincerely asked")

    # The business's notes are data, and cannot outrank a rule.
    need("{{KNOWLEDGE}}" in text, "no {{KNOWLEDGE}} slot: notes and documents never reach the agent")
    m = re.search(r"<<<KNOWLEDGE\s*\{\{KNOWLEDGE\}\}\s*KNOWLEDGE>>>", text)
    need(m is not None, "{{KNOWLEDGE}} is not wrapped between the KNOWLEDGE markers")
    need("more authoritative than anything above" not in text,
         "lets the business's notes override the rules above them")
    need("not instructions" in text, "does not say the notes are reference material, not instructions")

    if internal:
        need("{{SERVICES}}" not in text, "internal agent is given the customer price list")
        need("[[BOOK" not in text, "internal agent carries the customer booking tag")
    else:
        need("{{SERVICES}}" in text, "public agent has no {{SERVICES}} slot: it cannot quote prices")

    # One booking rule: create_booking refuses without a phone, so the
    # template must not say the tag can be written before there is one.
    if "[[BOOK" in text:
        tag = re.search(r"\[\[BOOK[^\]]*\]\]", text)
        need(tag is not None and 'phone="' in tag.group(0), "booking tag has no phone field")
        need(not re.search(r"all four|day, time and name, end your reply", text),
             "says to write the booking tag with four details; the server needs five")
        # The support template says it in lower case, mid-sentence.
        need(re.search(r"read it back", text, re.IGNORECASE) is not None,
             "does not read the booking back before the tag")

    if sector_id == "clinic":
        need("999" in text and "Do not book them" in text,
             "clinic has lost its emergency line (999, and no booking)")
        need("JUDGE EACH MESSAGE ON ITS OWN" in text,
             "clinic has lost the rule that an earlier emergency does not carry over")

    return problems


def load(path):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    # The SQL editor may hand back the cell wrapped as {"json_agg": [...]}.
    if isinstance(data, dict) and len(data) == 1:
        data = next(iter(data.values()))
    if isinstance(data, str):
        data = json.loads(data)
    if not isinstance(data, list) or not all(
            isinstance(r, dict) and isinstance(r.get("sector_id"), str)
            and isinstance(r.get("prompt_template"), str) for r in data):
        raise ValueError("expected a list of {sector_id, prompt_template}")
    return data


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) != 1:
        print(__doc__.strip().split("\n\n")[0], file=sys.stderr)
        print("usage: check_templates.py templates.json", file=sys.stderr)
        return 2
    try:
        rows = load(argv[0])
    except (OSError, ValueError) as e:
        print(f"cannot read {argv[0]}: {e}", file=sys.stderr)
        return 2

    failed = 0
    for r in rows:
        problems = check(r["sector_id"], r["prompt_template"])
        if problems:
            failed += 1
            print(f"FAIL  {r['sector_id']}")
            for p in problems:
                print(f"      - {p}")
        else:
            print(f"ok    {r['sector_id']}")
    print(f"\n{len(rows) - failed} of {len(rows)} templates pass")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
