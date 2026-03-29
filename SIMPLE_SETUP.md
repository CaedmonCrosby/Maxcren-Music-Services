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
window.SUPABASE_URL = "https://dqrrtrndszmeyggxvxfj.supabase.co";
window.SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRxcnJ0cm5kc3ptZXlnZ3h2eGZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNzc0MjMsImV4cCI6MjA4ODg1MzQyM30.BEv8wsNRysKqGEVakGxjFb-GlpDjSMte3BxvJPwm8_U";
window.AUTH_REDIRECT_URL = "http://localhost:8000/auth.html";
```

**Replace the placeholders:**
- Use `https://dqrrtrndszmeyggxvxfj.supabase.co` as your Project URL
- Use your Supabase anon key shown above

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

# 📧 **Email Notifications Setup**

## **Step 1: Get a Resend API Key**

1. Go to [resend.com](https://resend.com) and create a free account
2. Verify your email address
3. Go to **API Keys** in your dashboard
4. Click **"Create API Key"**
5. Copy the API key (it starts with `re_`)

## **Step 2: Set Supabase Secrets**

### **If you have Supabase CLI installed:**
```bash
# Replace with your Resend API key and admin email
supabase secrets set RESEND_API_KEY=re_Tihb2uk2_4Fi9Sw7CYdsezp3cnJcUkZJ3
supabase secrets set ADMIN_EMAIL=caedcros@gmail.com
```

### **If you don't have Supabase CLI:**

1. Go to your Supabase dashboard
2. Click **"Project Settings"** → **"Edge Functions"**
3. Click **"Environment variables"**
4. Add these secrets:
   - **Name:** `RESEND_API_KEY`
   - **Value:** `re_Tihb2uk2_4Fi9Sw7CYdsezp3cnJcUkZJ3` (your Resend API key)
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

## **Step 3.5: Run Database Migration**

### **With Supabase CLI:**
```bash
supabase db push
```

### **Without Supabase CLI:**
1. Go to Supabase dashboard → **"SQL Editor"**
2. Copy and paste the contents of `supabase/migrate_attachment_paths.sql`
3. Click **"Run"** to execute the migration

## **Step 4: Test Email Notifications**

1. Go to your website
2. Sign up as a test client
3. Submit a service request
4. Check your email inbox for the notification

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
- Check that RESEND_API_KEY secret is set in Supabase
- Verify your Resend API key is valid and active
- Check Supabase function logs for errors
- Make sure your admin email is correct

## **Admin access denied:**
- Make sure your user has admin role in the database
- Check the `app_roles` table in Supabase

---

# 📞 **Need Help?**

If you get stuck:
1. Check the browser console (F12) for error messages
2. Verify all URLs and keys are copied correctly
3. Check your Resend dashboard to see if emails are being sent
4. Look at Supabase Edge Function logs for detailed error messages

The setup is actually simpler than it looks - you just need to copy-paste the right values in the right places! 🎉</content>
<parameter name="filePath">d:\Downloads\Maxcren Music Services\Maxcren-Music-Services\SIMPLE_SETUP.md