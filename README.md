# quizzy

Unhinged personality quizzes, built to run free on Cloudflare.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/senkugen66-cmyk/quezyyyyyyyy)

## Put it online (free, about 5 minutes)

1. Click the **Deploy to Cloudflare** button above. Sign up for a free Cloudflare account if asked (no card needed).
2. Keep the suggested names and press **Create and deploy**. Cloudflare sets up the site and its database for you.
3. When it finishes, open the link it shows (it ends in `.workers.dev`) and add `/admin` to the end.
4. The first time, it asks you to create your creator password. That's it, you're in.

Every time this GitHub repo changes, Cloudflare updates the site automatically.

## Connect your own domain

1. Buy the domain (Cloudflare sells them at cost under **Domain Registration**, or use any registrar and add it to Cloudflare).
2. In Cloudflare open **Workers & Pages → quizzy → Settings → Domains & Routes → Add → Custom domain**, and type your domain.
3. In the creator panel, open **Site & SEO**, put your domain in "Your domain", and save.

## Make a quiz

Creator panel → **New quiz** (or "Add a sample quiz" to see a finished example, password 1234).

1. **Cover card**: title, category, cover image, and alt text describing the image.
2. **Google & SEO**: page link, Google title, Google description, intro text. The SEO checker turns green as you fix things.
3. **Results**: one result per letter. Whichever letter someone picks most wins. Pick what happens on a tie.
4. **Questions**: as many as you like.
5. **The wait**: wait time (default 2 hours), how many friends must open the link (default 6),
   your "Skip the time" link, your "Get the password" link and the 4-digit password.

Tick **Live** and press **Save**. Photos are shrunk automatically before upload.

## How the wait works

After the last question the result is hidden behind a face-down card. It flips when any one of these happens:
the timer runs out, 6 different friends open the link they were sent, they tap **Skip the time**
(your link opens in a new tab), or they type the right 4-digit password (checked on the server, never in the page).

## Google Search Console

The steps are on the **Site & SEO** page of the panel: add your domain, paste the verification tag, verify,
then submit `sitemap.xml`. The sitemap updates itself whenever you publish a quiz.

## Free plan limits (plenty to start)

Cloudflare's free plan gives 100,000 page loads a day and 5 GB of database space. If a quiz goes very viral,
the $5/month Workers plan raises that to 10 million a month.

## For developers

`npm install`, then `npm run dev` for a local copy, `npm run deploy` to publish with Wrangler.
