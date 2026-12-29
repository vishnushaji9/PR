# ProjectMotive

A responsive personal-planning website for study, fitness, running, diet, and everyday goals.

## Run it

Open `index.html` in a modern browser, or serve this folder from a local web server. The focus timer and task planner work without a build step or external packages.

## Included

- Local account sign-up, sign-in, and sign-out
- Create, edit, complete, filter, search, and remove dated tasks
- Study, gym, running, diet, and personal categories
- Daily task list, weekly and monthly progress charts, and category summaries
- 25- and 50-minute focus timer
- Responsive layout for desktop, tablet, and mobile

## Storage and authentication

This is a front-end demonstration, not a production authentication service. Account records and plans are stored in the browser's local storage; the sign-in session is kept in session storage. Passwords are salted and derived with PBKDF2 through the browser Web Crypto API. There is no server-side account recovery, synchronization, or authorization, so do not use this app to protect sensitive information. For multiple devices or production use, connect it to a trusted authentication and data service.
