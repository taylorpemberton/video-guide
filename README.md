# Video guide

Turn one long phone video into a private guide with chapters. Use it for a pet sitter, a house guest, or a new hire.

- **On a phone:** a list of chapters, then full-screen clips you tap through like stories.
- **On a computer:** chapters on the left, the video in the middle, written steps on the right.
- **Private:** one password locks every file. Search engines are told to stay out.

The page is one HTML file with no framework and no build step. The included example is about watering plants.

![The guide on a phone: chapter list, a clip playing, and the steps](docs/phone.png)

![The guide on a computer](docs/desktop.png)

## Make your own

You need [Node](https://nodejs.org) 22 or newer and [ffmpeg](https://ffmpeg.org). iPhone HDR video needs an ffmpeg with the `zscale` filter. The script tells you if yours does not have it.

1. Copy this repo and run `npm install`. If your guide shows a home or a person, keep your copy private: the clips are saved in the repo.
2. Edit `public/guide.json`: the title, then a `title`, `start`, `end` and `steps` for each chapter. Times look like `1:05.5`. Add `still` to choose the moment used for the picture.
3. Cut the video:

   ```bash
   npm run cut -- ~/Movies/my-video.mov
   ```

   If the sound is quiet, add `--gain 6`. Run it again each time you change a title or a time.
4. Replace `public/preview.jpg` (1200 × 630). Messaging apps show it with the link.
5. Look at it at http://localhost:8787. The password is in `.dev.vars`. Use Chrome or Firefox, because Safari may not keep the sign-in on a local address.

   ```bash
   cp .dev.vars.example .dev.vars
   npm run dev
   ```

To pick good cuts, start each chapter just before a sentence and end it in a pause.

## Put it online

The guide runs on [Cloudflare Workers](https://workers.cloudflare.com).

```bash
npm run deploy
npx wrangler secret put GUIDE_PASSWORD
```

The guide stays locked until the password is set. Choose a long one. A new password signs everyone out.

Add `#2` to the link to open chapter 2.

## Good to know

- The title and `preview.jpg` are public, so the link preview works. Everything else needs the password.
- Each network gets 10 password tries an hour. A sign-in lasts 90 days.
- The script leaves location data out of the clips.
- Cloudflare takes files up to 25 MiB, which is about 1 minute 50 seconds for each chapter.
- `npm run cut` deletes files in `clips`, `posters` and `thumbs` that no chapter uses.

## License

MIT
