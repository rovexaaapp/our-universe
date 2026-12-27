# Our Universe

A cinematic Three.js universe and a private gift. The GitHub Pages site serves the application and its licensed visual assets. Supabase verifies gift access and protects the story, private media, editor and timed releases.

## Local development

Use Node.js 24 and run npm ci followed by npm run dev.

To build and inspect the GitHub Pages version, run:

    VITE_PRIVATE_DELIVERY=1 npm run build
    npm run verify:pages
    VITE_PRIVATE_DELIVERY=1 npm run preview

Use the /our-universe/ path in the preview. The owner editor is at /our-universe/admin/ and requires the existing admin account. Keep access links and all personal content in the private delivery workflow.

The Publish Our Universe to GitHub Pages action can be dispatched on main after the owner verifies the private backend. The action checks the public artifact before upload and records the deployed revision.

See [Asset credits](ASSET_CREDITS.md).
