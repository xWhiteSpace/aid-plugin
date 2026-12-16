---
name: v-view
description: Rebuild the offline V-model debug view from .vmodel/ and serve .vmodel/docs/v-view.html for Safari.
---
Run the `aid-v-view` skill from the A.I.D plugin.

1. Locate `scripts/vmodel_vview.py` in the A.I.D plugin (search `~/.cursor/plugins/` for a path ending in `aid-plugin/scripts/vmodel_vview.py` if needed).
2. From the project root, rebuild:
   ```
   python3 <plugin>/scripts/vmodel_vview.py .vmodel --code <project-tree>
   ```
   Use the same `--code` tree as lint (source and tests). Omit `--code` only when there is no source yet.
3. Serve it in a terminal and leave that process running:
   ```
   python3 <plugin>/scripts/vmodel_vview.py .vmodel --code <project-tree> --serve
   ```
   The script prints `Paste into Safari: http://127.0.0.1:<port>/v-view.html`. Give the user that URL to paste into Safari. The IDE web browser and a `file://` open are not the way to show this page on a Mac. Confirm landing is the V with rails, floor grid, donut and Globe, that a level dot fly-in opens the list, then that Focus, World and Review respond.

Reply with the file path, the Safari URL, counts from the generator, and that the page is plan lineage, not proof. The terminal must stay open for the URL to keep working.
