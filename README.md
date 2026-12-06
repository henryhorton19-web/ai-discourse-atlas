# AI Discourse Atlas

An interactive map of how people in 25 countries talked about AI during one week, 28 September to 4 October 2026. It's built from YouTube comments, Bluesky posts, national forums and news articles, two thirds of them not in English.

I made it for the Investigating with AI course at Sciences Po, on my own: the data pipeline (collecting, cleaning, translating, labelling and adding up the posts), the analysis and the website.

Live site: [henryhorton19-web.github.io/ai-discourse-atlas](https://henryhorton19-web.github.io/ai-discourse-atlas/)

![The atlas: a world map of how warm or wary each country's AI discussion was. Hatched countries could flip sign under other reasonable choices.](docs/screenshots/map.png)

## What I found

In the median country, 63% of posts about AI were neutral, 18% positive, 9% negative and 9% mixed.

A country's score is its share of positive posts minus its share of negative posts, in percentage points, measured against the 25-country average. Brazil was the warmest at 9.0 points above average (95% confidence interval +5.5 to +12.7), and France the coolest at 9.1 below it (-11.7 to -6.6).

The labelling, described below, also gave each post a tone score from -2 to +2. A mixed-effects model splits the variation in those scores into the part between countries and the part between posts within a country, and 49% lies between countries. A 35-country survey of 30,994 people found 52% (Yankouskaya, 2026). A study of Twitter alone found under 1% (Rauchfleisch, 2025), so part of my figure probably comes from each country having its own forums.

Negative posts got 1.58 times the likes of neutral ones, but weighting posts by likes changed a country's score by a median of 0.3 points.

All of this is provisional until native speakers check the labels, and the site says so next to each result.

## Collecting the data

Opinion about AI is usually measured with surveys, which take months to run. I wanted to read what people write about it, in their own languages, and compare countries over the same week.

| Stage | Count |
| --- | --- |
| Texts collected and translated (posts, thread titles and the posts being replied to) | 100,902, of which 65,998 not in English |
| Posts I could place in a country | 88,961, in 33,687 threads |
| From YouTube and Bluesky | 61,979 |
| From forums: national Reddit communities, Nigeria's Nairaland and Turkey's Ekşi Sözlük | 25,672 |
| From news sites | 1,310 articles |
| Posts judged to be about AI, and scored | 53,524, from 37,426 people |

I used only public pages and APIs, with no logins and no paywall workarounds. The collectors obeyed each site's robots.txt (the file that says what automated tools may read), waited at least 3 seconds between requests, and stopped at a site's first refusal. YouTube's API allows 100 searches a day, so I first listed each country's main channels and then collected the comments under their videos. News came from GDELT, a free index of world news, one query a day, with outlet sitemaps, RSS feeds and the Internet Archive filling the gaps.

A post was placed in a country by the first rule that applied: a national site, a national community such as r/brasil, a location the author gave, or a language spoken mainly in one country, such as Turkish. A language spoken in several countries, such as Spanish or English, was never enough, and those posts stayed unplaced.

Then the pipeline cleaned the data:
- It counted posts that share at least 80% of their text once, which also caught copies of the same news-wire story.
- It flagged bots, organisations, and groups of 3 or more accounts posting near-identical text within 24 hours. Flagged posts stay in the data, so the robustness check below can drop them and compare.
- It replaced usernames with codes made by a keyed hash: the same person always gets the same code, and the code can't be turned back into the name. It also masked emails, links, handles and phone numbers in the text.

Two filters decided whether a post was about AI. The first was a list of search terms in each country's languages, slang included. Then Google's Gemini 3.8 Flash read each matching post and judged whether it was really about AI, since a reply in an AI thread can be about football. It also answered the same 14 questions about every post, covering tone, trust, worry about jobs, regulation, risks and benefits. It read each post in its original language and wasn't told the country, site, author or number of likes. The same model translated every text that wasn't in English, for the site.

![The Pipeline tab: three collectors, one shared format, one week](docs/screenshots/pipeline.png)

## Which differences are real

Each person counts once. A person's posts share a weight of 1, so someone who posts 50 times can't tip a country.

To get a confidence interval for each score, I rebuilt the week 500 times by drawing whole threads at random, with replacement, and recomputed the score each time (a cluster bootstrap). The middle 95% of those results is the interval.

I then recomputed every score 24 ways: counting each person once, each post once, or weighting posts by likes; with and without bots; with and without coordinated posts; and with all posts or only those placed in a country by the most reliable rules. In 13 countries, positive posts outnumbered negative ones (or the reverse) in all 24 versions, and in 5 more in almost all of them. In the other 7 the two are so evenly balanced that the answer flips, and the map hatches them. I collected posts from 27 countries, but Uganda and Bangladesh had fewer than 10 posts or 5 people, so they get no score.

To check the labels were consistent, the model labelled 12,602 posts a second time without seeing its first answers. The two passes agreed at 0.97 to 0.99 on Krippendorff's alpha, a 0-to-1 agreement score where 1 means identical. Labelling 5,110 posts from the English translation alone agreed with the original-language labels at 0.88 to 0.98.

What I haven't done yet, and the site says so:
- No native speaker has checked the labels. The agreement scores show the labels are stable, and only a human check can show they're correct.
- I compared many topic and country pairs without adjusting for the number of comparisons, so topic findings are marked exploratory.
- The statistical model is simpler than the one in my analysis plan, and the site lists every change from the plan.

| How sure is each score? | Would someone else get the same map? |
| --- | --- |
| ![Bootstrap intervals for Brazil, France and the United States, and a verdict on each claim](docs/screenshots/intervals.png) | ![The 24-way robustness check: 13 countries stable, 5 usually, 7 depend on the choices](docs/screenshots/robustness.png) |

## The site

The map uses an equal-area projection, so countries far from the equator, such as Canada and Russia, aren't drawn larger than they are. The colour scale is centred on the 25-country average. Countries that could flip are hatched, and those with too little data are grey.

Clicking a country opens its threads, translated into English with the original a click away, along with their replies. The site also has a brief for each country, a table view, search across every post (⌘K) and a switch for each kind of source. I presented it in class with its Present mode, a 10-slide, 4-minute talk run from the map.

![A Brazilian forum thread on AI in the courts, translated from Portuguese with the original one click away](docs/screenshots/thread.png)

## Run it locally

You need Node.js 20 or later, and Python 3.9 or later for the checks. D3 and the map data are bundled into the site, so there are no packages to install.

```bash
git clone https://github.com/henryhorton19-web/ai-discourse-atlas.git && cd ai-discourse-atlas
npm run dev       # serve the site at http://localhost:5173
npm run verify    # data checks and tests, also run before every deploy
```

This repository holds the site and its data. The site is one file, `site/index.html`, which reads `site/data/`. The collection and labelling pipeline ran separately and isn't published here. `pipeline/top_terms.py` rebuilds each country's key terms, and `legacy/` holds the first version of the site.

## Credits

Course: Investigating with AI (DHUM 25A43), taught by Alexis Perrier and Andrei Mogoutov, Sciences Po, autumn 2026.

Built with D3 and topojson-client (ISC), boundaries from Natural Earth (public domain), Inter and JetBrains Mono (SIL Open Font License), and stopword lists from [stopwords-iso](https://github.com/stopwords-iso/stopwords-iso) (MIT).
