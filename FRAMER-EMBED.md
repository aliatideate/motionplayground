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

Both exact parent origins are allowed in the app configuration. Framer editor/canvas origins are not yet allowed; use the published staging URL to check rendering, or provide the editor URL so its ancestry can be checked. The Railway source and Framer staging domain are cross-site, so existing SameSite=Lax unlock cookies may not persist there. Final unlock, reload, downloads and analytics checks must be performed with the custom source domain inside the published Ideate page.

The owner report cannot be embedded.
