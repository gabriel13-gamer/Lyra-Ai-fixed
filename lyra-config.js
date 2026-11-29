/*
 * Lyra site settings.
 *
 * Password reset emails are sent with EmailJS (free plan: 200 emails a month).
 * 1. Create a free account at https://www.emailjs.com
 * 2. Email Services → Add New Service → connect your Gmail (or any email). Copy the Service ID.
 * 3. Email Templates → Create New Template:
 *      Subject:   {{subject}}
 *      Content:   Hi {{to_name}},
 *
 *                 {{message}}
 *
 *                 — Lyra
 *      To Email:  {{to_email}}
 *    Save it and copy the Template ID.
 * 4. Account → General → copy your Public Key.
 * 5. Paste the three values below and commit. The public key is safe to publish.
 *
 * The same template sends sign-up confirmation codes and password reset codes.
 * Until these are filled in, Lyra shows the code on screen instead of emailing it.
 */
window.LYRA_CONFIG = {
  emailjs: {
    publicKey: "",
    serviceId: "",
    templateId: "",
  },
};
