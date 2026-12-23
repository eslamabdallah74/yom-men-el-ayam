# يوم من الأيام — قارئ الفصول

Static Arabic manga reader. Right-to-left, mobile first, one page at a time.

## Adding a chapter

1. Make a folder `content/<id>/` and put the pages in it, numbered `01.jpg`, `02.jpg`, …
2. Add the chapter to `content/chapters.json`:

```json
{ "id": "ch02", "title": "عنوان الفصل", "pages": 18, "ext": "jpg", "pad": 2 }
```

Order in the `chapters` array is the reading order. No code changes are needed:
page count, file names and chapter list all come from that file.

Optional: `thumb.jpg` inside the chapter folder is used as its cover in the list.
If `pages` is left out, the reader counts the pages itself until a page is missing.

## Structure

- `index.html` — the shell
- `assets/app.js`, `assets/style.css` — the reader
- `content/chapters.json` — the only file to edit when adding chapters
- `content/<id>/` — the page images
