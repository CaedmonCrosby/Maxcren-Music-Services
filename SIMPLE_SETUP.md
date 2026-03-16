# 🚀 **Simple Supabase Setup Guide for Beginners**

## **Step 1: Get Your Supabase Project Details**

1. Go to [supabase.com](https://supabase.com) and sign in
2. Click on your project (Maxcren Music Services)
3. In the left sidebar, click **"Settings"** → **"API"**
4. Copy these two values:
   - **Project URL** (looks like: `https://abcdefghijklmnop.supabase.co`)
   - **anon/public key** (long string starting with `eyJ...`)

## **Step 2: Create Environment File**

Create a new file called `env.js` in your project root folder (same place as `index.html`):

```javascript
// env.js - Your Supabase configuration
window.SUPABASE_URL = "https://your-project-url.supabase.co";
window.SUPABASE_ANON_KEY = "your-anon-public-key";
window.AUTH_REDIRECT_URL = "http://localhost:8000/auth.html";
```

**Replace the placeholders:**
- Replace `https://your-project-url.supabase.co` with your actual Project URL
- Replace `your-anon-public-key` with your actual anon key

## **Step 3: Add Environment File to HTML**

In `index.html`, `dashboard.html`, `admin.html`, and `auth.html`, add this line **before** the supabase-env.js script:

```html
<!-- Add this line right before the supabase-env.js script -->
<script src="env.js"></script>
<script src="js/supabase-env.js"></script>
```

## **Step 4: Test the Setup**

1. Open your website in a browser
2. Try to sign up or log in
3. Check the browser console (F12 → Console tab) for any errors

---

# 📧 **Email Notifications Setup**

## **Step 1: Choose an Email Service**

You need a service that can receive webhooks. Here are free options:

### **Option A: Webhook.site (Easiest for Testing)**
1. Go to [webhook.site](https://webhook.site)
2. Copy your unique URL (looks like: `https://webhook.site/abc123`)

### **Option B: Email Service with Webhooks**
- **SendGrid**, **Mailgun**, **Postmark** - Professional email services
- **Zapier** or **Make.com** - Automation tools that can receive webhooks and send emails

## **Step 2: Set Supabase Secrets**

### **If you have Supabase CLI installed:**
```bash
# Replace with your webhook URL and email
supabase secrets set NOTIFY_WEBHOOK_URL=https://webhook.site/your-unique-url
supabase secrets set ADMIN_EMAIL=caedcros@gmail.com
```

### **If you don't have Supabase CLI:**

1. Go to your Supabase dashboard
2. Click **"Project Settings"** → **"Edge Functions"**
3. Click **"Environment variables"**
4. Add these secrets:
   - **Name:** `NOTIFY_WEBHOOK_URL`
   - **Value:** `https://webhook.site/your-unique-url` (or your email service webhook)
   - **Name:** `ADMIN_EMAIL`
   - **Value:** `caedcros@gmail.com`

## **Step 3: Deploy the Functions**

### **With Supabase CLI:**
```bash
supabase functions deploy notify-new-submission
supabase functions deploy notify-service-update
```

### **Without Supabase CLI:**
1. Go to Supabase dashboard → **"Edge Functions"**
2. Click **"Deploy"** for each function
3. Or use the SQL editor to run the function deployment

## **Step 4: Test Email Notifications**

1. Go to your website
2. Sign up as a test client
3. Submit a service request
4. Check your webhook.site page or email inbox

---

# 🔧 **Quick Troubleshooting**

## **"Supabase configuration missing" error:**
- Make sure `env.js` is in the right folder
- Check that the script tag is added to HTML files
- Verify your URL and key are correct

## **Dashboard not loading:**
- Check browser console for errors
- Make sure you're logged in
- Verify Supabase URL is accessible

## **No email notifications:**
- Check that secrets are set in Supabase
- Verify webhook URL is working
- Check Supabase function logs for errors

## **Admin access denied:**
- Make sure your user has admin role in the database
- Check the `app_roles` table in Supabase

---

# 📞 **Need Help?**

If you get stuck:
1. Check the browser console (F12) for error messages
2. Verify all URLs and keys are copied correctly
3. Test with webhook.site first (it's free and shows you exactly what data is sent)

The setup is actually simpler than it looks - you just need to copy-paste the right values in the right places! 🎉</content>
<parameter name="filePath">d:\Downloads\Maxcren Music Services\Maxcren-Music-Services\SIMPLE_SETUP.md