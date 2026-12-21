# Motion Playground — Framer setup

Published page: https://ideateinnovation.com/resources/motion-playground
Staging page: https://broader-screen-540358.framer.app/resources/motion-playground

## DNS records to add

| Type | Name | Value |
| --- | --- | --- |
| CNAME | motion | gydr32lj.up.railway.app |
| TXT | _railway-verify.motion | Copy the verification value from Railway → service Settings → Custom Domain |

Leave the existing website DNS records in place. These are additional records for the motion subdomain. Wait for Railway ownership verification and HTTPS certificate issuance.

## Framer Embed

Once DNS and HTTPS are ready, use this URL in the Embed component:

https://motion.ideateinnovation.com/#why

Give the embed full available width and a viewport-height frame (for example 100vh). The application scrolls within that frame. The browser address remains the Framer page URL. The iframe source remains inspectable, as with any embed.

For public-preview testing before DNS is ready, the existing https://motionplayground.up.railway.app/#why URL can be used after the embedding fix is deployed.

## Testing

Both exact parent origins are allowed in the app configuration. Framer editor/canvas origins are not yet allowed; use the published staging URL to check rendering, or provide the editor URL so its ancestry can be checked. The Railway source and Framer staging domain are cross-site, so partitioned unlock cookies need browser support. Final unlock, reload, downloads and analytics checks must be performed with the custom source domain inside the published Ideate page.

The owner report cannot be embedded.

## Remove the vertical sidebar line

The published Framer page has a decorative layer named **Border**, rendered as `.framer-j3zd2l`, above the iframe (`z-index: 10`). Its left edge crosses the playground sidebar. Hide/delete that Border layer on the Motion Playground page in Framer and republish. This is outside the embedded app; changing sidebar CSS cannot remove a parent-page overlay.

If using page-specific Custom Code instead, add this style on this page only:

```html
<style>
.framer-j3zd2l[data-framer-name="Border"] { display: none !important; }
</style>
```
