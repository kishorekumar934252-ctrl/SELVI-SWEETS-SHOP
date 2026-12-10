# SELVI SWEETS

A responsive international storefront for Selvi Sweets in Virudhunagar, Tamil Nadu. The site is built with HTML, CSS, and JavaScript and uses a Django service as the authority for customer sessions, catalog prices, inventory, delivery eligibility, shipping quotes, orders, payments, and owner operations.

The storefront uses “A Tradition of Taste and Quality” and the requested “Since 1966” brand line. It does not publish unverified business contact details. No testimonial, customer name, rating, or product review is seeded.

## Project layout

- `index.html`, `styles.css`, `app.js` — premium, responsive storefront and PWA interface.
- `assets/` — locally bundled product and editorial SVG artwork.
- `manifest.webmanifest`, `service-worker.js`, `icon.svg` — installable app shell. Only static same-origin files are cached; API responses are never cached.
- `backend/` — Django project, JSON API, database models, migrations, tests, production `Procfile`, and requirements.

## Run locally on Windows

Use Python 3.12 or newer. From PowerShell:

```powershell
Set-Location .\backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
$env:DJANGO_DEBUG = "true"
$env:DJANGO_SECRET_KEY = "local-development-key-change-me"
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

Open `http://127.0.0.1:8000`. The Django server serves the frontend and API on the same origin; leave `API_BASE_URL` empty in `index.html`. The superuser can access `/admin/` and the owner dashboard. For a development session, Django prints outgoing email to the console.

## Customer authentication and owner access

Customer registration stores a Django-hashed password and an inactive account until the customer opens the email verification link. In local development, the email backend prints the link in the Django terminal. Password-reset links are also sent by email and are single-use. The account area provides profile updates, verified-phone enrollment, private order history, order tracking, saved delivery addresses, and logout.

Email/password and owner sign-in use separate API endpoints. Only Django staff accounts created by an authorised operator can use the owner sign-in or access owner APIs; public registration never grants staff permissions. Create an owner account from `backend/` with `python manage.py createsuperuser`.

Google and SMS authentication are deliberately unavailable until configured:

- **Google:** set `GOOGLE_OAUTH_CLIENT_ID` to a Google OAuth 2.0 Web application client ID. Add the exact local and production site origins to its authorised JavaScript origins. The frontend uses Google's Identity Services button, and Django verifies the returned ID token against that client ID. Do not put a client secret in frontend code.
- **Phone OTP:** set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID` for a Twilio Verify service that supports SMS in the target countries. Customers first verify a phone in their signed-in profile; only verified numbers can use phone login. OTP codes are checked by Twilio and are never generated or accepted locally.
- **Email:** local development uses Django's console email backend. Production registration and password recovery require working `EMAIL_HOST`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, and `DEFAULT_FROM_EMAIL` values. If missing, those actions are explicitly unavailable.

The site uses Django CSRF protection and server-side sessions with HTTP-only, same-site cookies; production cookies require HTTPS. Authentication-attempt cooldowns use Django's configured cache. For deployments with multiple workers, set `REDIS_URL` to a protected shared Redis endpoint so throttles are shared across processes.

The migration seeds the eight requested products at ₹450/kg for sweets and ₹430/kg for snacks, with **zero stock**. Record actual inventory in the owner dashboard before taking orders. No countries are enabled for shipping by default.

Product ratings, averages, and review counts are calculated from the database. A customer may review a product only after an order containing it is marked delivered and paid; COD payments must be explicitly confirmed by the owner before delivery is completed. Each review is tied to the purchased product and order item, and the customer's name is not displayed. The verified-review migration removes legacy reviews that cannot be linked to a completed purchase. The storefront labels the snack category **Karam** while the existing database category key remains `snacks`.

The eight products in the catalog migration are the requested store catalog, not sample sales. Their initial stock is zero. No test orders, customer reviews, or sales totals are seeded.

The staff-only owner dashboard lists recent orders with customer, delivery, status, and payment details; accepts orders by moving them to preparation and rejects/cancels eligible unpaid orders. Its product editor supports creating, editing, and safely deleting products; image uploads; descriptions; Sweets/Karam categories; INR prices; the 250 g, 500 g, and 1 kg pack options; stock; order availability; and publishing. Published changes come from Django's database catalog and appear to customers after refresh. A product with order history is deliberately archived by deactivation instead of deleted. Uploaded product photos are limited to JPG, PNG, or WebP images up to 5 MB and are validated server-side. Staff can moderate verified-purchase reviews in Django admin.

## Shipping and international orders

Customers select a country and provide a state or province, city, postal code, phone number, and street address. Django supplies country and subdivision lists and calculates the quote from configured shipping zones. Currency and catalog prices are INR.

In the owner dashboard:

1. Create a shipping zone and configure its INR base fee, per-kilogram fee, optional free-shipping threshold, and optional postal-code prefixes.
2. Select the permitted payment methods for that zone. Razorpay remains unavailable unless server credentials are configured.
3. Assign a zone to a country and explicitly enable delivery.

Checkout stays blocked unless the server confirms the country, postal area, stock, shipping rate, and an eligible payment method. A country without an active assigned zone is not deliverable. Shipping-zone configuration must reflect real carrier coverage and costs; the application does not discover or promise international carrier service by itself.

## Payments and email

Set payment credentials only in the backend environment:

- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`

Configure the Razorpay webhook at `/api/payments/webhook/`. Razorpay orders are created by Django, inventory is reserved while payment is pending, and an order is marked paid only after server-side signature verification or a valid webhook. Razorpay eligibility, international card acceptance, and settlement vary by merchant account and destination; confirm them with Razorpay before enabling online payment in any zone. No payment success is simulated.

For customer and owner email notifications, configure `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS`, `DEFAULT_FROM_EMAIL`, and `ORDER_NOTIFICATION_EMAIL`. Order creation sends the customer a confirmation or pending-payment message and sends the configured owner mailbox the order details. Verified Razorpay payments and owner status changes generate follow-up messages. Delivery failures are logged; monitor application logs and verify SMTP delivery before launch.

Schedule `python manage.py expire_payment_reservations` to run periodically (for example, every few minutes) so abandoned online-payment reservations release inventory. Monitor the Django application logs for expired reservations and payment-provider webhook failures.

## Production deployment

Use PostgreSQL and HTTPS. Copy and replace the example values in `backend/.env.example` in the deployment platform's secret/environment configuration; Django does not read that template file automatically. Production startup fails closed unless it has a PostgreSQL `DATABASE_URL`, a unique secret key of at least 50 characters, a public `DJANGO_ALLOWED_HOSTS` hostname, an HTTPS CSRF origin, SMTP configuration, and `ORDER_NOTIFICATION_EMAIL`. Google, SMS, and Razorpay credentials are optional, but their corresponding features remain unavailable until configured.

- `DJANGO_SECRET_KEY` with a unique, randomly generated secret.
- `DJANGO_DEBUG=false`, `DJANGO_ALLOWED_HOSTS`, and `DJANGO_CSRF_TRUSTED_ORIGINS`.
- A production PostgreSQL `DATABASE_URL`.
- SMTP settings and the owner's notification email.
- `CLOUDINARY_URL` from the shop's Cloudinary account. Production startup requires it so product photos use persistent cloud storage rather than an ephemeral application disk. Keep the full URL in server-side environment secrets only; never place it in `index.html` or JavaScript.
- Payment/provider credentials only when the relevant methods are ready.

Create a Cloudinary account and set its server-side `CLOUDINARY_URL` environment variable using the private URL shown by Cloudinary (format: `cloudinary://<api_key>:<api_secret>@<cloud_name>`). Do not share the secret URL in chat or commit it to source control. Product images are public storefront assets; Cloudinary's API secret remains server-side and is not included in image URLs.

From the deployment service's `backend/` working directory, install `requirements.txt`, run `python manage.py check --deploy`, `python manage.py migrate`, and `python manage.py collectstatic --noinput`, then start the web service using the included `Procfile` (Gunicorn). Create the owner account using `python manage.py createsuperuser` in a one-off console/release shell; never create or share it in source control. Configure HTTPS and verify the host's forwarded-protocol behavior: set `DJANGO_SECURE_PROXY_SSL_HEADER=true` only when a trusted TLS proxy overwrites `X-Forwarded-Proto`. Enable HSTS on subdomains or preload only when every affected hostname is HTTPS-ready.

Django static files are compressed and manifest-hashed by WhiteNoise; run `collectstatic` on each release. Bundled product artwork remains in `assets/`; owner-uploaded product photos use Cloudinary in production and local `backend/media/` storage for development. The storefront includes a branded 404 page and `robots.txt`. Set the canonical public domain and sitemap in SEO metadata once the real domain is selected; no domain is assumed here.

The website has **not** been deployed by this preparation. Before launch, choose a hosting provider/domain, configure secrets and database backups, verify production SMTP, add real shipping zones, set actual inventory, configure Razorpay test/live credentials and a signed webhook, and complete real-device/provider acceptance testing. Google OAuth and Twilio OTP also require their provider setup and approved origins/regions.

## Useful checks

From `backend/`:

```powershell
python manage.py check
python manage.py check --deploy
python manage.py makemigrations --check --dry-run
python manage.py test store
```

The customer bag is the only commerce state stored in browser storage. Accounts, addresses, catalog data, inventory, shipping settings, payments, reviews, and orders are handled by Django and synchronized through the database. The PWA shell may load offline, but checkout and other server-dependent actions require a live connection.
