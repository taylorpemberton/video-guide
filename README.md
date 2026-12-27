# Video guide

A mobile web page that plays your clips like an Instagram story. It is one HTML file and a folder of videos. The page needs no install and no build.

![The clip list, a clip playing, and the written steps](docs/phone.png)

## Make your own

1. Click **Code → Download ZIP** and open the folder.
2. Put your videos in `clips`. MP4 (H.264) plays on every phone.
3. Open `index.html` in a text editor. Change the titles, videos and steps at the top of the script.
4. Double-click `index.html` to see it.

## Cut one long video into clips

If you filmed everything in one take, `cut.mjs` splits it for you. You need [Node](https://nodejs.org) 22 or newer and [ffmpeg](https://ffmpeg.org). Give it the video, then a start and an end for each clip:

```bash
node cut.mjs ~/Movies/my-video.mov 0:00-0:42 0:42-1:30.5
```

- It writes `clips/1.mp4`, `clips/2.mp4` and so on, and **replaces files with those names**.
- It makes the clips small enough for phones, fixes washed-out iPhone HDR color, and removes the location your phone saved.
- Add `--gain 6` if the sound is quiet.
- Start each clip just before a sentence and end it in a pause.

## Share it

Upload the folder to any static host, such as GitHub Pages, Netlify or Cloudflare Pages. Then send the link.

Add `#2` to the link to open clip 2.

The page has no password: anyone with the link can watch. It asks search engines to stay away. Delete the `robots` line in `index.html` if you want to be found.

## License

MIT
