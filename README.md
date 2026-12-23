# First Break

A free site that tells college students which internships in India they can actually get. It reads each post in full, sorts it into **Open to you**, **Ask first** or **Not for you**, and quotes the employer's line.

- The Gulf is hidden for now. To show it again, set `GULF_ON` to `true` in `site/trial.js` and put the wording back.
- `site/` the website. Plain HTML and JavaScript, no build step.
- `functions/api/ai.js` the AI endpoint, for Cloudflare Pages with a Workers AI binding named `AI`.
- `pipeline/refresh.py` collects internships every morning. `pipeline/discover.py` looks for new employers every week. Python standard library only.
- `pipeline/coverage_check.py` measures what the site is missing.

The collector checks robots.txt where a source has one, reads slowly, and links to the original post. To have a company's listings removed, open an issue.

Some employer names come from Common Crawl, kalil0321/ats-scrapers (CC0 data) and [latmay/ats-career-page-urls](https://huggingface.co/datasets/latmay/ats-career-page-urls) (CC BY 4.0, changed: filtered and merged).
