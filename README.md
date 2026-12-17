# inthespacebetweenyouand.me

Edit a conversation in `conversations/`, then push to `main`: CI builds and deploys the site.

## Generating new pages

Dependencies are managed with [uv](https://docs.astral.sh/uv/): they are declared in `pyproject.toml` and pinned in `uv.lock` (PyYAML is currently the only one).

Build every conversation in `conversations/` into `dist/` (`index.yml` becomes `dist/index.html`, `1.yml` becomes `dist/1/index.html`, and so on), copying assets and hand-made pages from `static/` through untouched. `uv run` syncs the locked environment automatically:

```bash
uv run generate-page.py
```

To render a single conversation to stdout (or to a file with `--output`):

```bash
uv run generate-page.py conversations/index.yml
uv run generate-page.py conversations/index.yml --output dist/output.html
```

To set up the environment explicitly, or after changing dependencies (`uv add <pkg>` / `uv remove <pkg>` updates `pyproject.toml` and `uv.lock`):

```bash
uv sync
```

## Deployment recovery

The deploy workflow has separate `build` and `deploy` jobs. If a run fails in the `deploy` job (for example, "No artifacts named github-pages were found"), re-run **failed jobs only**. Never "Re-run all jobs" for a run whose build job already uploaded its artifact: that uploads a second artifact with the same name into the same run, which `deploy-pages` rejects. If in doubt, start a fresh run with **Run workflow** or a new push.
