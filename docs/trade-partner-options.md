# Finding somebody to trade with: three ways

A is built on the branch `overnight/puremon-find-trader`, B has a test page, C is only a proposal. All three keep the lists on the fans' phones: no board, no messages through the site, no new
data on the server. A list means the spare cards (譲) and the missing cards (求) of one fan.

|                            | A. Search on X                   | B. Show or send a list                               | C. Paste a post                         |
| -------------------------- | -------------------------------- | ---------------------------------------------------- | --------------------------------------- |
| What it does               | finds posts of other fans        | compares two lists, exact in both directions         | compares a post with the fan's own list |
| Other fan needs            | a post with the usual tags       | a list on the site                                   | a post as text                          |
| Steps in the queue         | open 交換相手を探す, tap Xで探す | one fan shows a QR code, the other points the camera | copy the post, paste it                 |
| Extra requests to the site | 0                                | sharing 0, each comparison one page visit            | 0 on the open page                      |

One page visit today: 1 function run logged out, 2 to 3 logged in, and the card catalog from the page cache. The first
visit loads about 330 KB, later ones about 50 KB. 500 comparisons a month are at most 1,500 function runs, 1.2% of the
125,000 in the plan, and at most 0.17 GB.

## A. Search on X

Every trade text of the site ends with `#ピュアモン #譲渡` or `#ピュアモン譲渡`. A button opens the X search for both,
limited to the last two weeks, and to a member or collection if the fan wants.

- **Live day:** a fan in the queue taps once, sees who offers what today, and answers on X.
- **Other people's data:** the site neither sees nor keeps anything. X shows only what is public there.
- **What could go wrong:** X asks for a login. Posts that use other tags or only a picture are not found. A search for a
  member finds posts that offer the member and posts that want the member.

## B. Show or send a list

The list goes into a link, shown as a QR code or copied into the trade text. The person who opens it sees which cards
fit in both directions.

- **It fits.** The missing and spare cards of all 1,310 cards, two bits per card, in one compressed block per fan: 152
  characters with 88 cards in 4 collections, 454 with 800 cards in all 18. Check values add a few characters. Apple's
  code reader read all sizes from a clean image; a camera pointed at a phone was not tested.
- **It stays private.** The list stands behind `#` in the address. Browsers do not send that part to a server, so
  Netlify does not see it and a shared link is not a new page for the cache or for crawlers.
- **Live day:** two fans talk, one shows the code, the other scans it: 3 cards to get, 3 to give. One code works for a
  whole group. The scanning phone needs a connection. The code can be saved as a picture before entering the hall.
- **Other people's data:** a photographed code gives away card numbers and a time. The X name is added only if the fan
  switches it on. A link on X stays there, so the page shows its time first and marks lists older than 14 days.
- **False links:** the page accepts only card numbers, counts, a time and a valid X name. A false link can still carry
  somebody else's name, so the page says that the name is not checked and links to the profile.

What has to be solved for B:

- **The opening browser must have the fan's own list.** Without a login the list is saved in one browser. Links tapped in
  iPhone apps such as X usually open in a browser of the app, which does not see Safari's data
  ([Microsoft](https://learn.microsoft.com/en-us/entra/msal/objc/customize-webviews),
  [Okta](https://developer.okta.com/blog/2022/01/13/mobile-sso)). The site can also be installed on the home screen,
  which probably has its own storage as well.
- **Login loses the link.** After login the site always opens Home. The link has to be kept and restored.
- **No list yet.** Every card would count as missing and everything would seem to fit. The page then shows the other
  list only and offers to record cards. Collections without any recorded card are left out of the comparison.
- **Nothing fits.** The page says so and shows the whole list.
- **Changed collections.** Positions in an old link would point to other cards. A check value per collection finds that;
  the page leaves the collection out and says so.
- **The code stays black on white** in dark mode, with a hint to turn up the brightness.

## C. Paste a post

- **Live day:** after a search on X, a fan copies a post and pastes it. The site marks what fits and what it could not
  read. It is the only comparison that works when the other fan does not use the site.
- **Other people's data:** the post contains another fan's words and name. It stays on the phone, is not sent and not
  saved.
- **What could go wrong:** many formats, lists as pictures, nicknames. A wrong reading sends somebody to the wrong fan.
  Only the site's own format is certain.

## Not known yet

- How many posts with these tags there are. X search needs a login, so it was not looked at.
- Whether X keeps the part behind `#` when it shortens a link. One test post answers it.
- Which browser opens a scanned or tapped link on a real iPhone and a real Android phone, and whether it has the list.

## Recommendation

1. **Build A now.** It is the only way that finds a stranger. It is one button, costs nothing and needs nothing from
   other fans.
2. **Then test B on two real phones**, with one test post on X. If the list is there after scanning and tapping, build
   the QR code and the link together, because they share the result page.
3. **Leave C** until A shows how fans write their posts.

A public board inside the site is left out on purpose: it would store lists of other fans and need reports and somebody
who looks after it.

## Test for B on two phones

`node tools/trade-link-test/serve.mjs --phones` starts a small page in the Wi-Fi of this Mac with made-up lists; it has
nothing to do with the live site. Open the address it prints, follow the five steps, stop it with Ctrl+C. The second
phone's code has the size of a list with all 18 collections. The Mac prints for every request whether the list part
reached it. Without `--phones` only this Mac can open it.
If the phones cannot open the page, put `ADDRESS=<the Wi-Fi address of this Mac>` in front. macOS may ask whether Node may accept connections.
