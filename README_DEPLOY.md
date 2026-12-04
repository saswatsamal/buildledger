# BuildLedger deployment

## GitHub
1. Create a private GitHub repository.
2. Upload the project files from this folder. Do not upload `.env` or `node_modules`.
3. Commit to the `main` branch.

## Netlify
1. Add new site -> Import an existing project -> GitHub.
2. Select this repository and branch `main`.
3. Build command: leave blank. Publish directory: `.`
4. Add environment variables: `MONGODB_URI`, `MONGODB_DB`, `JWT_SECRET`.
5. Deploy site.

## MongoDB Atlas
Ensure the database user's credentials are valid and Atlas Network Access permits connections from Netlify. For initial testing, `0.0.0.0/0` allows access from any IP; use a strong database password and least-privilege database user. Restrict access further if using a fixed egress solution.

Never commit `.env`, database credentials, or JWT secrets.


## Cloudinary expense attachments
Add these Netlify environment variables (Functions scope / All scopes):
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

The app supports up to 10 JPG, PNG, WEBP or PDF attachments per expense, maximum 10 MB each. Files upload to the `buildledger/expenses` Cloudinary folder. The MongoDB expense document stores attachment metadata and secure URLs. Keep all Cloudinary credentials private and never commit them to GitHub.

`MONGODB_DB` is optional; the backend defaults to `buildledger` when it is not set. `MONGODB_URI` and `JWT_SECRET` remain required.


## Mobile dashboard layout refresh

The dashboard now uses a compact green mobile layout: a top expenditure summary with floor/average metrics, a smooth monthly trend line, category progress bars, and tappable recent-expense rows. Desktop dashboard styling and the existing authentication, MongoDB, and Cloudinary bill-preview flows remain in place.


## Resend admin email notifications
BuildLedger sends an email to all active MongoDB users whose `role` is `admin` (case-insensitive) after an expense is created, updated, or deleted. Email delivery is best-effort: a Resend outage or email configuration issue does not undo a successful expense change.

1. Create a free account at https://resend.com/ and create an API key.
2. Verify a sending domain in Resend. The sender address must use that verified domain.
3. In Netlify, add these environment variables for Functions / all scopes:
   - `RESEND_API_KEY` – your Resend API key.
   - `RESEND_FROM_EMAIL` – for example `BuildLedger <notifications@your-verified-domain.com>` (replace with an address on your verified domain).
4. Confirm each admin user in MongoDB `buildledger.users` has `isActive: true`, `role: "admin"`, and a valid `email`.
5. Redeploy the site.

Do not put the Resend API key in frontend code or commit it to GitHub. The app sends email only from Netlify Functions. If these variables are missing, expense operations still work and email notifications are skipped.
