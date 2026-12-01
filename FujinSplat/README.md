# FujinSplat project page

Static page (`index.html`, `static/`), no build step. To publish with GitHub Pages, push this folder to a repository
and enable Pages for its default branch (root folder).

The Code links point to https://github.com/I2WM/FujinSplat.

Media: `static/videos/work/` (the two loops of "01 Fly-throughs"), `static/videos/method/` (the fly-through of the
method walk-through), `static/images/method/` (the steps of the walk-through), `static/images/views/` (352 WebP,
about 3.5 MB: eight rooms, four novel views each, ten methods, FujinSplat and the clean capture).

The project film uses a YouTube player. The local cover loads with the page, and the player loads after a click.
The page pauses the film when it leaves the viewport and resumes playback on return if it paused the film.
Opening the page as a local file uses the direct YouTube link.

The opening smoke sweep plays once per browser tab (sessionStorage), ends at any scroll, click or key, and is off with
reduced motion or without WebGL. `?intro` replays it, `?nointro` turns it off.

Fonts are served from `static/fonts/` (Cinzel and Inter, SIL Open Font License 1.1, license texts beside them). The page connects to YouTube when a visitor plays the project film.
