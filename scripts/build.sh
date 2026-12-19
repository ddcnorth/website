#!/bin/sh
set -eu

# Publish only website files, keeping repository documentation out of the site.
cd "$(dirname "$0")/.."
node scripts/render.mjs
rm -rf _site
mkdir _site
cp index.html 404.html _site/
cp -R services approach about stories fr assets licenses _site/
touch _site/.nojekyll
# Pages consumes these rules on the server. Keep them out of the GitHub mirror.
if [ "${CF_PAGES:-}" = "1" ]; then cp scripts/story-redirects _site/_redirects; fi
