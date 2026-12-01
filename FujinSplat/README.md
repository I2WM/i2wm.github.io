# FujinSplat project page

Static page (`index.html`, `static/`), no build step. To publish with GitHub Pages, push this folder to a repository
and enable Pages for its default branch (root folder).

The Code links point to https://github.com/I2WM/FujinSplat.

Media: `static/videos/work/` (the two loops of "01 Fly-throughs"), `static/videos/method/` (the fly-through of the
method walk-through), `static/images/method/` (the steps of the walk-through), `static/images/views/` (352 WebP,
about 3.5 MB: eight rooms, four novel views each, ten methods, FujinSplat and the clean capture).

The page plays `static/videos/fujinsplat_video_720p.mp4` (about 47 MB, a keyframe every 2 s) and links
`static/videos/fujinsplat_video.mp4` (1080p, about 93 MB) as a file. GitHub accepts files up to 100 MB and warns
above 50 MB; to keep the repository small, the 1080p file can be left out and its link removed from `index.html`.

The film starts by itself, muted, when half of it is on screen (browsers allow sound only after a click; the
"Sound on" button unmutes it), pauses when it leaves the screen and resumes when it returns. With reduced motion or a
data saver it waits for the Play button.

The opening smoke sweep plays once per browser tab (sessionStorage), ends at any scroll, click or key, and is off with
reduced motion or without WebGL. `?intro` replays it, `?nointro` turns it off.

Fonts are served from `static/fonts/` (Cinzel and Inter, SIL Open Font License 1.1, license texts beside them). The page loads nothing from other sites.
