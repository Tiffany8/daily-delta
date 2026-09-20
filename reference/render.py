#!/usr/bin/env python3
"""Render a digest JSON (PRD §5) to an Artifact-ready HTML fragment.

Usage: python render.py digests/2026-09-08-daily.json > digests/2026-09-08-daily.html
No doctype/html/head/body — the Artifact tool wraps it.
"""
import html
import json
import sys
from urllib.parse import urlparse
from datetime import date

CSS = """
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap">
<style>
:root{
  --bg:#F3F5F7; --surface:#FFFFFF; --ink:#16202A; --muted:#5D6B78; --rule:#D9DFE5;
  --accent:#0E6E6D; --accent-ink:#0A5150; --change:#9A4A0A; --change-bg:#FBEFE3;
  --none-bg:#E6EBEF; --read:#3B4FA0; --read-bg:#E8EBF7; --code-bg:#EEF1F4;
  --shift:#0A5150; --shift-bg:#DDEFEE; --lesson:#7A2E5B; --lesson-bg:#F5E4EE; --tech:#3A5A1C; --tech-bg:#E6F0DA;
}
@media (prefers-color-scheme: dark){ :root:not([data-theme="light"]){
  --bg:#0F1418; --surface:#161C22; --ink:#E6EAEE; --muted:#95A2AE; --rule:#28323B;
  --accent:#4FB8B6; --accent-ink:#7FD0CE; --change:#F0A55C; --change-bg:#2C2015;
  --none-bg:#222A31; --read:#9FB0F0; --read-bg:#1D2238; --code-bg:#1D242B;
  --shift:#7FD0CE; --shift-bg:#12302F; --lesson:#E9A3CC; --lesson-bg:#33182A; --tech:#B7DB8F; --tech-bg:#1F2E14;
}}
:root[data-theme="dark"]{
  --bg:#0F1418; --surface:#161C22; --ink:#E6EAEE; --muted:#95A2AE; --rule:#28323B;
  --accent:#4FB8B6; --accent-ink:#7FD0CE; --change:#F0A55C; --change-bg:#2C2015;
  --none-bg:#222A31; --read:#9FB0F0; --read-bg:#1D2238; --code-bg:#1D242B;
  --shift:#7FD0CE; --shift-bg:#12302F; --lesson:#E9A3CC; --lesson-bg:#33182A; --tech:#B7DB8F; --tech-bg:#1F2E14;
}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--ink);font-family:"IBM Plex Sans",system-ui,-apple-system,sans-serif;font-size:16px;line-height:1.5;margin:0}
main{max-width:480px;margin:0 auto;padding:20px 16px 56px}
.mono{font-family:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,monospace}
header{display:flex;flex-direction:column;gap:4px;padding-bottom:16px;border-bottom:1px solid var(--rule)}
header .kicker{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
header h1{font-size:22px;font-weight:600;margin:0;text-wrap:balance}
header .meta{font-size:13px;color:var(--muted);font-variant-numeric:tabular-nums}
.item{padding:20px 0;border-bottom:1px solid var(--rule);display:flex;flex-direction:column;gap:10px}
.item.carried{opacity:.72}
.tags{display:flex;gap:8px;align-items:center;font-size:11.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.tag{padding:2px 7px;border-radius:3px;background:var(--none-bg);color:var(--ink);letter-spacing:.06em}
.tag.change{background:var(--change-bg);color:var(--change)}
.tag.read{background:var(--read-bg);color:var(--read)}
h2{font-size:19px;line-height:1.3;font-weight:600;margin:0;text-wrap:balance}
p{margin:0}
.why{color:var(--ink)}
details{border:1px solid var(--rule);border-radius:6px;background:var(--surface)}
summary{cursor:pointer;padding:10px 12px;font-weight:500;font-size:15px;display:flex;justify-content:space-between;gap:8px;list-style:none}
summary::-webkit-details-marker{display:none}
summary .est{color:var(--muted);font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap}
summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:6px}
.steps{margin:0;padding:0 12px 12px 32px;display:flex;flex-direction:column;gap:8px;font-size:15px}
.steps li code, .why code{font-family:"IBM Plex Mono",monospace;font-size:.88em;background:var(--code-bg);padding:1px 4px;border-radius:3px}
pre{margin:0 12px 12px;padding:10px;background:var(--code-bg);border-radius:4px;font-size:12.5px;line-height:1.45;overflow-x:auto}
pre .lbl{display:block;color:var(--muted);font-size:11px;letter-spacing:.06em;text-transform:uppercase;margin-bottom:4px}
.sources{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13px}
.sources a{color:var(--accent-ink);text-decoration:none;border-bottom:1px solid var(--rule)}
.sources a:hover,.sources a:focus-visible{border-bottom-color:var(--accent)}
.quiet{padding:48px 0;text-align:center;color:var(--muted);font-size:17px}
footer{padding-top:16px;font-size:12.5px;color:var(--muted);line-height:1.6}
footer .held{margin-top:8px}
.tag.shift{background:var(--shift-bg);color:var(--shift)}
.tag.lesson{background:var(--lesson-bg);color:var(--lesson)}
.tag.technique{background:var(--tech-bg);color:var(--tech)}
.tag.debate{background:var(--read-bg);color:var(--read)}
.act{font-size:13px;color:var(--muted)}
.media{display:block;position:relative;border-radius:6px;overflow:hidden;border:1px solid var(--rule);background:var(--code-bg);aspect-ratio:16/9}
.media img{width:100%;height:100%;object-fit:cover;display:block}
.media .play{position:absolute;left:10px;bottom:10px;display:flex;align-items:center;gap:6px;padding:4px 9px;border-radius:4px;background:rgba(14,20,24,.78);color:#fff;font-size:12.5px;font-variant-numeric:tabular-nums}
.media .play svg{width:10px;height:10px;fill:#fff}
.media .ch{position:absolute;right:10px;bottom:10px;padding:4px 9px;border-radius:4px;background:rgba(14,20,24,.78);color:#fff;font-size:12px;max-width:55%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
details.primer{border-style:dashed}
.primer-body{padding:0 12px 12px;display:flex;flex-direction:column;gap:8px;font-size:14.5px;line-height:1.5}
figcaption em{font-style:normal;opacity:.8}
.shipped{padding:18px 0;border-bottom:1px solid var(--rule)}
.shipped h3{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:0 0 10px;font-weight:500}
.shipped ul{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:10px}
.shipped li{font-size:14.5px;line-height:1.45}
.shipped li details{margin-top:6px}
.shipped .src{font-size:12.5px;color:var(--muted)}
.shipped .src a{color:var(--accent-ink);text-decoration:none}
.carried-list li{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px}
.carried-list li>a{color:var(--ink);text-decoration:none;flex:1 1 60%}
.carried-list li details{flex-basis:100%;margin-top:4px}
.carried-list .tag{font-size:10.5px;text-transform:uppercase;letter-spacing:.06em}
.mark{display:flex;gap:8px;align-items:center;margin-top:2px}
.mark button{font:inherit;font-size:12.5px;padding:5px 10px;border:1px solid var(--rule);
border-radius:99px;background:transparent;color:var(--muted);cursor:pointer;line-height:1.2}
.mark button:hover{border-color:var(--accent);color:var(--accent-ink)}
.mark button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.item[data-done] .mark button[data-act="done"],.item[data-done] .mark button[data-act="skip"]{display:none}
.item[data-done]{opacity:.55}
.item[data-done] .done-note{display:inline}
.done-note{display:none;font-size:12.5px;color:var(--muted)}
.done-note button{margin-left:6px;font-size:12px;padding:3px 8px}
.carried-list li[data-done]{display:none}
.carried-list:not(:has(li:not([data-done]))){display:none}
.carried-list details{border:none;background:none;border-radius:0}
.carried-list summary{padding:0;font-size:12.5px;font-weight:400;color:var(--accent-ink);display:inline}
.carried-list details[open] summary{margin-bottom:6px}
.carried-list details .steps{padding-left:0;font-size:14px;color:var(--muted)}
section.wk{padding:22px 0;border-bottom:1px solid var(--rule);display:flex;flex-direction:column;gap:12px}
section.wk h2{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:500}
figure{margin:0;display:flex;flex-direction:column;gap:8px}
figure svg{width:100%;height:auto;display:block;color:var(--ink)}
figcaption{font-size:13.5px;color:var(--muted)}
.q{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--rule);border-radius:6px;background:var(--surface)}
.q .qn{font-size:12px;color:var(--muted);letter-spacing:.06em;text-transform:uppercase}
.q p{font-size:15.5px}
.q .opts{display:flex;flex-direction:column;gap:6px}
.q button{font:inherit;font-size:14.5px;text-align:left;padding:8px 10px;border:1px solid var(--rule);border-radius:5px;background:var(--bg);color:var(--ink);cursor:pointer}
.q button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.q button.right{border-color:var(--accent);background:var(--tech-bg)}
.q button.wrong{border-color:var(--change);background:var(--change-bg)}
.q textarea{font:inherit;font-size:14.5px;width:100%;min-height:64px;padding:8px;border:1px solid var(--rule);border-radius:5px;background:var(--bg);color:var(--ink)}
.q .exp{font-size:14px;color:var(--muted);border-top:1px solid var(--rule);padding-top:8px}
.q .exp[hidden]{display:none}
.task{padding:14px;border:1px solid var(--accent);border-radius:6px;background:var(--surface);display:flex;flex-direction:column;gap:8px}
.task .est{font-size:13px;color:var(--muted)}
.task ol{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px;font-size:15px}
.task .keep{font-size:14px;color:var(--muted)}
@media (prefers-reduced-motion: no-preference){ .q button{transition:background .12s} }
</style>
"""

def esc(s):
    return html.escape(str(s), quote=True)

def inline_code(s):
    # backtick spans → <code>
    out, parts = [], esc(s).split("`")
    for i, p in enumerate(parts):
        out.append(f"<code>{p}</code>" if i % 2 else p)
    import re as _re
    return _re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", "".join(out))

def render_action(a):
    k = a.get("kind", "none")
    if k == "none":
        return ""
    est = f'<span class="est">~{a.get("est_minutes", "?")} min</span>'
    if k == "change":
        steps = "".join(f"<li>{inline_code(s)}</li>" for s in a.get("steps", []))
        blocks = ""
        if a.get("before"):
            blocks += f'<pre class="mono"><span class="lbl">before</span>{esc(a["before"])}</pre>'
        if a.get("after"):
            blocks += f'<pre class="mono"><span class="lbl">after</span>{esc(a["after"])}</pre>'
        return (f'<details><summary><span>Change · {esc(a.get("target",""))}</span>{est}</summary>'
                f'<ol class="steps">{steps}</ol>{blocks}</details>')
    if k == "read":
        hl = "".join(f"<li>{inline_code(h)}</li>" for h in a.get("highlights", []))
        why = f'<p class="steps" style="padding-left:12px">{esc(a.get("why_read_anyway",""))}</p>' if a.get("why_read_anyway") else ""
        is_video = "youtube.com" in a["url"] or "youtu.be" in a["url"]
        verb = "Watch" if is_video else "Read"
        host = urlparse(a["url"]).netloc.replace("www.", "")
        return (f'<details><summary><span>{verb} · <a href="{esc(a["url"])}" '
                f'target="_blank" rel="noopener">{esc(host)} ↗</a></span>{est}</summary>'
                f'<ul class="steps">{hl}</ul>{why}</details>')
    return ""

def render_media(m):
    if not m or m.get("kind") != "video":
        return ""
    img = f'<img src="{m["thumb"]}" alt="">' if m.get("thumb") else ""
    mins = f'{m["minutes"]} min' if m.get("minutes") else "video"
    ch = f'<span class="ch">{esc(m.get("channel",""))}</span>' if m.get("channel") else ""
    return (f'<a class="media" href="{esc(m["url"])}" aria-label="Watch: {esc(m.get("channel",""))}, {mins}">{img}'
            f'<span class="play"><svg viewBox="0 0 10 10"><path d="M1 0l8 5-8 5z"/></svg>{mins}</span>{ch}</a>')

def render_primer(p):
    if not p:
        return ""
    return (f'<details class="primer" open><summary><span>Primer · {esc(p["term"])}</span><span class="est">~1 min</span></summary>'
            f'<div class="primer-body">{"".join(f"<p>{inline_code(x)}</p>" for x in p["text"])}</div></details>')

def render_item(it):
    kind = it["action"]["kind"]
    carried = it.get("carry_count", 0) > 0
    tag = it.get("tag", it["topic"])
    tags = [f'<span class="tag {esc(tag)}">{esc(tag)}</span>', f"<span>{esc(it['topic'])}</span>"]
    if kind != "none":
        est_m = it["action"].get("est_minutes")
        verb = "watch" if kind == "read" and ("youtube.com" in it["action"].get("url","") or "youtu.be" in it["action"].get("url","")) else {"change":"do","read":"read"}[kind]
        tags.append(f'<span class="act">{verb} · ~{est_m} min</span>')
    if carried:
        tags.append(f"<span>carried ×{it['carry_count']}</span>")
    srcs = " ".join(f'<a href="{esc(s["url"])}" target="_blank" rel="noopener">{esc(s["name"])} · {esc(s["date"][5:])}</a>' for s in it["sources"])
    return (f'<article class="item{" carried" if carried else ""}" id="{esc(it["id"])}" '
            f'data-item="{esc(it["id"])}">'
            f'<div class="tags">{"".join(tags)}</div>'
            f'<h2>{esc(it["headline"])}</h2>'
            f'{render_media(it.get("media"))}'
            f'<p class="why">{inline_code(it["why_it_matters"])}</p>'
            f'{render_primer(it.get("primer"))}'
            f'{render_action(it["action"])}'
            f'<div class="sources">{srcs}</div>'
            f'{MARK}</article>')

MARK = ('<div class="mark">'
        '<button type="button" data-act="done">Done</button>'
        '<button type="button" data-act="skip">Not relevant</button>'
        '<span class="done-note">marked<button type="button" data-act="undo">undo</button></span>'
        '</div>')


def render_shipped(rows):
    if not rows:
        return ""
    lis = []
    for r in rows:
        src = " · ".join(f'<a href="{esc(x["url"])}">{esc(x["name"])}</a>' for x in r.get("sources", []))
        lis.append(f'<li>{inline_code(r["line"])} <span class="src">{src}</span>{render_action(r.get("action", {"kind":"none"}))}</li>')
    return f'<section class="shipped"><h3>Shipped</h3><ul>{"".join(lis)}</ul></section>'

def render_weekly(d):
    out = []
    dg = d.get("diagram")
    if dg:
        heading = {"week": "The week in one diagram", "concept": f'One concept, drawn: {esc(dg.get("concept",""))}'}.get(dg.get("mode","week"), "Diagram")
        out.append(f'<section class="wk"><h2>{heading}</h2><figure role="img" aria-label="{esc(dg["alt"])}">{dg["svg"]}<figcaption>{dg.get("caption","")}</figcaption></figure></section>')
    qz = d.get("quiz")
    if qz:
        qs = []
        for n, q in enumerate(qz, 1):
            if q["type"] == "mc":
                opts = "".join(f'<button type="button" data-ok="{"1" if i==q["answer"] else "0"}">{esc(o)}</button>' for i, o in enumerate(q["options"]))
                body = f'<div class="opts">{opts}</div>'
            else:
                body = f'<textarea placeholder="Your answer"></textarea><div class="opts"><button type="button" class="reveal">Show model answer</button></div>'
            qs.append(f'<div class="q" data-item="{esc(q["item"])}"><span class="qn">Q{n} · {esc(q["type"] if q["type"]!="mc" else "multiple choice")}</span><p>{inline_code(q["prompt"])}</p>{body}<div class="exp" hidden>{inline_code(q["explanation"])}</div></div>')
        out.append('<section class="wk"><h2>Quiz — five questions, concepts only</h2>' + "".join(qs) + "</section>")
    t = d.get("task")
    if t:
        steps = "".join(f"<li>{inline_code(x)}</li>" for x in t["steps"])
        out.append(f'<section class="wk"><h2>This week\'s task</h2><div class="task"><strong>{esc(t["title"])}</strong><span class="est">~{t["est_minutes"]} min · marks {", ".join(t["verifies"])} verified when done</span><ol>{steps}</ol><p class="keep">You keep: {esc(t["keeps"])}</p></div></section>')
    return "".join(out)

MARK_JS = """<script>\n(function(){\n  var KEY='delta.mastery';\n  function read(){try{return JSON.parse(localStorage.getItem(KEY)||'{}')}catch(e){return {}}}\n  function write(m){try{localStorage.setItem(KEY,JSON.stringify(m))}catch(e){}}\n  function paint(){\n    var m=read();\n    document.querySelectorAll('[data-item]').forEach(function(el){\n      if(m[el.dataset.item]){el.setAttribute('data-done',m[el.dataset.item])}\n      else{el.removeAttribute('data-done')}\n    });\n  }\n  document.addEventListener('click',function(e){\n    var b=e.target.closest('.mark button'); if(!b) return;\n    var el=b.closest('[data-item]'); if(!el) return;\n    var m=read(), act=b.dataset.act;\n    if(act==='undo'){delete m[el.dataset.item]} else {m[el.dataset.item]=act==='skip'?'dismissed':'acted'}\n    write(m); paint();\n  });\n  paint();\n})();\n</script>"""

QUIZ_JS = """<script>
document.querySelectorAll('.q').forEach(q=>{
  const exp=q.querySelector('.exp');
  q.querySelectorAll('button[data-ok]').forEach(b=>b.addEventListener('click',()=>{
    q.querySelectorAll('button[data-ok]').forEach(x=>{x.disabled=true;if(x.dataset.ok==='1')x.classList.add('right')});
    if(b.dataset.ok!=='1')b.classList.add('wrong');
    exp.hidden=false;}));
  const r=q.querySelector('.reveal'); if(r)r.addEventListener('click',()=>{exp.hidden=false;r.disabled=true;});
});
</script>"""

def render(d):
    dt = date.fromisoformat(d["date"])
    items = d.get("items", [])
    new = [i for i in items if i.get("carry_count", 0) == 0]
    carried = [i for i in items if i.get("carry_count", 0) > 0]
    est = sum(i["action"].get("est_minutes", 0) for i in new if i["action"]["kind"] == "change")
    est_read = sum(i["action"].get("est_minutes", 0) for i in new if i["action"]["kind"] == "read")
    body = "".join(render_item(i) for i in new) if new else \
        '<p class="quiet">Quiet day — nothing needs your attention.</p>'
    if carried:
        rows = "".join(f'<li data-item="{esc(c["id"])}"><span class="tag {esc(c.get("tag", c["topic"]))}">{esc(c.get("tag", c["topic"]))}</span> <a href="#{esc(c["id"])}-open">{inline_code(c["headline"])}</a> <span class="src">×{c["carry_count"]}</span>'
                       f'<details id="{esc(c["id"])}-open"><summary>why it mattered ›</summary><p class="steps" style="padding-left:12px">{inline_code(c["why_it_matters"])}</p>{render_action(c["action"])}</details></li>' for c in carried)
        body += f'<section class="shipped carried-list"><h3>Still open · {len(carried)} from earlier</h3><ul>{rows}</ul></section>'
    body += render_shipped(d.get("shipped", []))
    weekly = render_weekly(d) if d["type"] == "weekly" else ""
    title = "Weekly Delta" if d["type"] == "weekly" else "Daily Delta"
    read_est = "~15–20 min" if d["type"] == "weekly" else "~60 s"
    held = d.get("held", [])
    held_html = ""
    if held:
        held_html = '<div class="held">Held for tomorrow: ' + "; ".join(esc(h["note"]) for h in held) + "</div>"
    note = f'<div class="held">{esc(d["footer_note"])}</div>' if d.get("footer_note") else ""
    return f"""<title>{title}</title>{CSS}
<main>
<header>
  <span class="kicker mono">{title}</span>
  <h1>{dt.strftime("%A, %B %-d")}</h1>
  <span class="meta">{len(new)} new{f" · {len(carried)} carried" if carried else ""} · {read_est}{f" · ~{est_read} min to watch/read" if est_read else ""}{f" · ~{est} min if you do the changes" if est else ""}</span>
</header>
{body}
{weekly}
<footer>Tier 1 read: Anthropic news, platform release notes, Claude Code changelog, Willison, Husain. Karpathy blocked, Cherny via changelog.{held_html}{note}</footer>
</main>{QUIZ_JS if weekly else ""}{MARK_JS}"""

if __name__ == "__main__":
    with open(sys.argv[1]) as f:
        sys.stdout.write(render(json.load(f)))
