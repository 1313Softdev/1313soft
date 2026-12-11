# 1313 Software Developers

A responsive company website and owner dashboard built with Node.js, Express, EJS and MySQL.

## Run locally

1. Install Node.js 22 or later and create a MySQL 8 database. Create an application user with access to that database. The server initializes its tables on startup using `schema.sql`. Give the application user CREATE and SELECT, INSERT, UPDATE and DELETE on that database.
2. Run `npm ci` and copy `.env.example` to `.env`. Set `DATABASE_URL` and `ADMIN_EMAIL`. URL-encode special characters in the MySQL username or password.
3. Generate the password hash with the Bash commands below and paste the output into `ADMIN_PASSWORD_HASH`. Generate a separate `FORM_SECRET` with the last command and paste its output into `.env`.

   ```bash
   read -rs -p 'Admin password (at least 12 characters): ' website_password
   printf '\n'
   printf '%s' "$website_password" | node scripts/password.js
   unset website_password
   node -p "require('node:crypto').randomBytes(32).toString('hex')"
   ```

4. Run `npm start`. The website is at `http://localhost:3000/`, the dashboard is at `/admin`, and `/health` checks the database connection.

## Dashboard

- **Website content** edits the company name, home headline, introduction, about section and service list.
- **Search and sharing** edits page title, meta description, keywords, canonical URL, social image and Google Search Console verification token. Changes render in the homepage HTML.
- **Contact and email** edits the public email, phone and private recipient. Each submission is saved in MySQL first and emailed to the private recipient when SMTP is configured. The visitor email is set as Reply-To. The **Enquiries** section shows the latest 100 submissions and their delivery status. Pending entries can be read there if SMTP is missing. A delivery marked Sent means the SMTP server accepted the email.
- **Advertising** configures an AdSense publisher ID and optional display slot. Leave the publisher ID empty to disable the script. AdSense delivery depends on Google's site approval and your AdSense account configuration. The AdMob URL, app ID and ad unit ID are stored in the dashboard for use with a separate mobile app.
- **Software demos** lets you create, edit, publish, unpublish and remove listings. Set a demo URL before publishing. Add an image URL or upload a PNG, JPEG or WebP image up to 2 MB. A stored upload takes precedence over an image URL. The initial catalogue is empty so it can be filled with your own software.

## Deploy

Run on a host that supports persistent Node.js processes and a MySQL connection. Set the environment variables through the host, enable HTTPS, and set `NODE_ENV=production` so cookies require HTTPS. If your Node process sits behind a reverse proxy, configure `TRUST_PROXY_HOPS` for that topology and restrict direct access to the process. Keep the SMTP credentials and password hash in the host's environment settings. Set the dashboard's private recipient and send a test enquiry once SMTP is configured.

For an AdSense site review, add your live domain in your AdSense account and configure the dashboard publisher ID. Google documents the approval process at https://support.google.com/adsense/answer/7584263.
