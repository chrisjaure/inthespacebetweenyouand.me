#!/usr/bin/env python3
"""Generate conversation pages from YAML files using template.html.

Two modes:

  Batch (no argument): build every ``conversations/*.yml`` into ``dist/``
  (``index.yml`` -> ``dist/index.html``, ``1.yml`` -> ``dist/1/index.html``),
  copying static assets (``style.css``, ``script.js``) and any hand-made
  static subpages (e.g. ``kay-christmas-2023/``) through untouched.

  Single file: render one conversation to stdout, or to ``--output``.
"""

import argparse
import html
import re
import shutil
import sys
from pathlib import Path
from string import Template
from urllib.parse import quote

import yaml

ALLOWED_ROLES = {"incoming", "outgoing"}
REQUIRED_FIELDS = ("title", "input")


class ConversationError(ValueError):
    """Raised when a conversation file does not match the expected shape."""


def load_conversation(path: Path) -> dict:
    try:
        with path.open(encoding="utf-8") as f:
            data = yaml.load(f, Loader=yaml.SafeLoader)
    except yaml.YAMLError as exc:
        raise ConversationError(f"{path}: invalid YAML: {exc}") from exc

    if not isinstance(data, dict):
        raise ConversationError(f"{path}: expected a mapping at the top level")

    for field in REQUIRED_FIELDS:
        if field not in data:
            raise ConversationError(f"{path}: missing required field {field!r}")
        if not isinstance(data[field], str):
            raise ConversationError(f"{path}: field {field!r} must be a string")

    messages = data.get("messages", [])
    if not isinstance(messages, list):
        raise ConversationError(f"{path}: 'messages' must be a list")

    for i, message in enumerate(messages):
        where = f"{path}: messages[{i}]"
        if not isinstance(message, dict) or len(message) != 1:
            raise ConversationError(
                f"{where}: expected a single mapping like '- incoming: text'"
            )
        role, body = next(iter(message.items()))
        if role not in ALLOWED_ROLES:
            raise ConversationError(
                f"{where}: unknown role {role!r} (expected one of {sorted(ALLOWED_ROLES)})"
            )
        texts = body if isinstance(body, list) else [body]
        if not all(isinstance(text, str) for text in texts):
            raise ConversationError(f"{where}: message text must be a string or list of strings")

    return data


def _natural_key(stem: str) -> tuple:
    # Sort embedded numbers numerically (2 before 10), other text as-is.
    return tuple(
        int(part) if part.isdigit() else part for part in re.split(r"(\d+)", stem)
    )


def order_conversation_paths(paths: list[Path]) -> list[Path]:
    """Drawer order: the root story (index) first, then the rest naturally."""
    return sorted(paths, key=lambda p: (p.stem != "index", _natural_key(p.stem)))


def render_nav(entries: list[tuple[str, str]], asset_prefix: str, current_stem: str | None) -> str:
    """Render drawer rows for (stem, title) entries, hrefs relative to this page."""
    items: list[str] = []
    for stem, title in entries:
        label = html.escape(title)
        if stem == current_stem:
            items.append(
                f'<li><span class="drawer-link is-current" aria-current="page">{label}</span></li>'
            )
        else:
            if stem == "index":
                href_path = asset_prefix or "./"
            else:
                href_path = f"{asset_prefix}{quote(stem, safe='')}/"
            href = html.escape(href_path, quote=True)
            items.append(f'<li><a class="drawer-link" href="{href}">{label}</a></li>')
    return "".join(items)


def render_conversation(
    data: dict,
    template_text: str,
    asset_prefix: str,
    nav_entries: list[tuple[str, str]] | None = None,
    current_stem: str | None = None,
) -> str:
    parts: list[str] = []
    for message in data.get("messages", []):
        role, body = next(iter(message.items()))
        texts = body if isinstance(body, list) else [body]
        bubbles = "".join(
            f'<div class="message">{html.escape(text)}</div>' for text in texts
        )
        parts.append(f'<div class="{role}">{bubbles}</div>')

    page = Template(template_text).substitute(
        title=html.escape(data["title"]),
        input=html.escape(data["input"]),
        conversation="".join(parts),
        asset_prefix=asset_prefix,
        nav=render_nav(nav_entries or [], asset_prefix, current_stem),
    )
    return page if page.endswith("\n") else page + "\n"


def output_relpath(source: Path, dist_dir: Path) -> Path:
    """Map conversations/index.yml -> dist/index.html, 1.yml -> dist/1/index.html."""
    if source.stem == "index":
        return dist_dir / "index.html"
    return dist_dir / source.stem / "index.html"


def asset_prefix_for(output_path: Path, dist_dir: Path) -> str:
    """Prefix ('' at the root, '../' one level down) so assets resolve anywhere."""
    rel_parent = output_path.parent.relative_to(dist_dir)
    depth = 0 if str(rel_parent) == "." else len(rel_parent.parts)
    return "../" * depth


def copy_static_assets(static_dir: Path, dist_dir: Path, generated: set[str]) -> None:
    """Copy root assets and hand-made subpages from static/ into dist/.

    Subdirectories named after a conversation (1/, 2/, ...) hold generated
    HTML and are skipped, as is the generated root index.html.
    """
    if not static_dir.is_dir():
        return
    for entry in sorted(static_dir.iterdir()):
        if entry.is_file() and entry.name != "index.html":
            shutil.copy2(entry, dist_dir / entry.name)
        elif entry.is_dir() and entry.name not in generated:
            shutil.copytree(entry, dist_dir / entry.name)


def build_all(conversations_dir: Path, template_text: str, static_dir: Path, dist_dir: Path) -> list[Path]:
    sources = order_conversation_paths(list(conversations_dir.glob("*.yml")))
    if not sources:
        raise ConversationError(f"no .yml conversations found in {conversations_dir}")

    # Load everything before wiping dist/, so a bad file cannot leave a
    # half-built site behind, and so every page can link to the others.
    loaded = [(source, load_conversation(source)) for source in sources]
    nav_entries = [(source.stem, data["title"]) for source, data in loaded]

    if dist_dir.exists():
        shutil.rmtree(dist_dir)
    dist_dir.mkdir(parents=True)

    written: list[Path] = []
    for source, data in loaded:
        out_path = output_relpath(source, dist_dir)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(
            render_conversation(
                data,
                template_text,
                asset_prefix_for(out_path, dist_dir),
                nav_entries=nav_entries,
                current_stem=source.stem,
            ),
            encoding="utf-8",
        )
        written.append(out_path)

    copy_static_assets(static_dir, dist_dir, generated={s.stem for s in sources})
    return written


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Generate a conversation page from a YAML file. "
        "With no file argument, builds all conversations in --conversations-dir into --dist-dir."
    )
    parser.add_argument(
        "document",
        nargs="?",
        help="conversation YAML file to render to stdout (or --output); omit to build all",
    )
    parser.add_argument("--output", type=Path, help="write the single rendered page here instead of stdout")
    parser.add_argument("--conversations-dir", type=Path, default=Path("conversations"))
    parser.add_argument("--template", type=Path, default=Path("template.html"))
    parser.add_argument("--static-dir", type=Path, default=Path("static"))
    parser.add_argument("--dist-dir", type=Path, default=Path("dist"))
    args = parser.parse_args(argv)

    try:
        template_text = args.template.read_text(encoding="utf-8")
    except OSError as exc:
        print(f"error: cannot read template {args.template}: {exc}", file=sys.stderr)
        return 2

    try:
        if args.document:
            document = Path(args.document)
            data = load_conversation(document)
            # Single renders still get a drawer, built from sibling YAML
            # files in the same directory (usually just this one).
            siblings = order_conversation_paths(list(document.parent.glob("*.yml")))
            nav_entries = [
                (path.stem, load_conversation(path)["title"]) for path in siblings
            ]
            page = render_conversation(
                data,
                template_text,
                asset_prefix="",
                nav_entries=nav_entries,
                current_stem=document.stem,
            )
            if args.output:
                args.output.parent.mkdir(parents=True, exist_ok=True)
                args.output.write_text(page, encoding="utf-8")
            else:
                sys.stdout.write(page)
        else:
            written = build_all(
                args.conversations_dir, template_text, args.static_dir, args.dist_dir
            )
            for path in written:
                print(f"built {path}")
    except ConversationError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2

    return 0


if __name__ == "__main__":
    sys.exit(main())
