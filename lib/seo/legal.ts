/**
 * The Privacy Policy (/privacy) and Terms of Use (/terms). Written to match
 * what the app actually does (see CLAUDE.md) - if a feature starts collecting
 * or sharing something new, update this text in the same change.
 *
 * Plain-language drafts, written under India's Digital Personal Data
 * Protection Act, 2023 (DPDP) - they should be reviewed by a lawyer, who may
 * also add OneGrasp's registered legal name and address, a named grievance
 * officer and a refund policy.
 */
import type { Block } from "@/lib/blog";

export const LEGAL_UPDATED = "2026-12-07";

export const PRIVACY: Block[] = [
  { p: "OneGrasp (\"we\", \"us\") runs this website and app (careerfitment.onegrasp.com): career assessments and reports, a learning dashboard, tools for schools and colleges, and the Workplace Stress Check for working professionals. This policy explains what personal data we collect, why, who it is shared with, and the choices and rights you have. Many of our users are under 18, so we have written it to be read by students and their parents." },
  { h2: "The short version" },
  { ul: [
    "We collect what we need to give you your assessment, report and dashboard, and to run our service.",
    "We don't sell your personal data.",
    "Your school sees your results and progress only if you link your account to a school that uses OneGrasp.",
    "You can ask to see, correct or delete your data at any time - [send a request here](/privacy/request) or email support@onegrasp.com.",
  ] },
  { h2: "What we collect" },
  { ul: [
    "**Account details** - your name, email, phone number, class or stage, city, age, school or college name, the career you're thinking of, and how sure you feel about it. Your password is handled by our sign-in provider (Google Firebase); we never see it.",
    "**Your assessment** - your answers, how long you took, and the results and report we produce from them.",
    "**What you do on the dashboard** - lessons you finish, pages and tools you open, time spent in each area, your Year Plan and Career GPS progress, practice scores in the Aptitude and Communication Labs, your resume, saved jobs, Career Passport entries and similar things you create.",
    "**Voice and writing practice** - when you record an answer in the Communication Lab or a mock interview, the recording is sent to be turned into text and is **not stored**. We keep the transcript (shortened) and the scores. If that service is unavailable, your browser's own speech recognition may be used instead, under your browser's terms. Writing you submit for feedback is kept with its feedback.",
    "**Payments** - if you pay, our payment provider (Razorpay) handles your card or UPI details. We keep the payment reference, amount and any coupon used - never card or bank details.",
    "**Messages and requests** - messages between you and your school or OneGrasp, and requests you send us (such as Spotlight, school partnership or privacy requests), with any file you attach.",
    "**Working professionals** - your Workplace Stress Check answers and results, and your experience band. For career-stage comparisons we keep one anonymous row (band and scores, no name or contact) per person.",
    "**Weekly Championship** - if you take part: your answers, your time on each question, how often you left the test page, how often your camera went off or was covered during the test (the camera picture itself stays on your device - it is never recorded or sent to us), a random code saved in your browser to tell devices apart, and a scrambled (hashed) form of your network address. We use these only to score the contest and keep it fair. Your first name, the first letter of your last name, your class and your score appear on the leaderboard for other signed-in students. If you win, we use your contact details to check your entry and pay the prize (to a parent or guardian if you are under 18).",
    "**Technical data** - your IP address and browser details (used briefly to keep the service secure, for example to stop spam), and settings saved in your own browser (such as drafts and which page you were on).",
  ] },
  { h2: "Why we use it" },
  { ul: [
    "To create your account, run your assessment and produce your report and dashboard.",
    "To show your progress, suggest next steps and send you emails you asked for (for example deadline reminders or your report).",
    "To give AI-powered feedback on your writing, speaking, resume and interview answers.",
    "To let your school or college support you, if you linked your account to one.",
    "To take payments and keep the records the law requires.",
    "To keep the service secure, fix problems and improve it.",
    "To measure how well our advertising works (see \"Analytics and advertising\" below).",
  ] },
  { p: "We use your data on the basis of your consent (or your parent's or guardian's, for children), and for the legitimate uses the law allows - such as keeping records we are legally required to keep." },
  { h2: "Children" },
  { p: "If you are under 18, please use OneGrasp with your parent's or guardian's knowledge and permission. Parents and guardians can contact us at any time to see, correct or delete their child's data, or to withdraw consent - use the [request form](/privacy/request) and choose \"my child's account\"." },
  { h2: "Who we share it with" },
  { ul: [
    "**Your school or college** - only if you entered the name of an institution that uses the OneGrasp portal. It sees your profile, results, report and progress so its counsellors can guide you, and can message you.",
    "**Your parents** - only what you choose to share with them, for example a Family Decision Room link.",
    "**Service providers who run parts of OneGrasp for us**, under their own security and privacy terms: Google Firebase (sign-in and database), Vercel (hosting and privacy-friendly site analytics), Supabase (the job listings), Razorpay (payments), Groq and DeepSeek (the AI that turns speech into text and gives feedback on text you submit), our email provider, Upstash (spam protection, using IP addresses briefly), Twilio (voice calls a school may send to parents), and Meta (advertising measurement).",
    "**Authorities** - when the law requires it.",
  ] },
  { p: "Some of these providers process data outside India. We don't sell personal data or share it for other companies' own marketing." },
  { h2: "Analytics and advertising" },
  { p: "We use Vercel Analytics to count visits without cookies. We also use the Meta Pixel, which tells Meta (Facebook and Instagram) which of our pages are visited so we can measure our advertising; Meta may use cookies for this. You can limit this through your Meta ad settings and your browser's cookie and tracking settings." },
  { h2: "How long we keep it" },
  { p: "We keep your data while your account is active, so your report, progress and certificates stay available. When you ask us to delete your account, we delete or anonymise your personal data, except records the law requires us to keep for a period (for example payment and tax records). Certificates you have shared stay checkable at their link until the account is deleted." },
  { h2: "Your rights" },
  { ul: [
    "**Access** - ask for a summary of the personal data we hold about you and how we use it.",
    "**Correction** - ask us to correct, complete or update it.",
    "**Erasure** - ask us to delete it.",
    "**Withdraw consent** - at any time; this doesn't affect what was done before.",
    "**Nominate** someone to exercise these rights for you if you are unable to.",
    "**Complain** - to us first, and if you're not satisfied, to the Data Protection Board of India.",
  ] },
  { p: "To use any of these, [send a request](/privacy/request) or email support@onegrasp.com. We'll confirm it's you (or that you're the parent or guardian) before acting, and reply without undue delay." },
  { h2: "Security" },
  { p: "Data travels encrypted (HTTPS). Access to the database is restricted by security rules, so only you, your linked school and authorised OneGrasp staff can see your data, and admin access needs a verified account. No system is perfectly secure; if a breach affected you, we would tell you and the authorities as the law requires." },
  { h2: "Contact and grievances" },
  { p: "For any question, request or complaint about your data, write to **support@onegrasp.com** or call **+91 89777 60442**. We aim to reply as quickly as we can." },
  { h2: "Changes" },
  { p: "If we change this policy, we'll update the date below, and tell you on the dashboard or by email when the change is significant." },
];

export const TERMS: Block[] = [
  { p: "These terms apply when you use OneGrasp (careerfitment.onegrasp.com) - as a student, a parent, a school or college, or a working professional. By creating an account or using the service, you agree to them. Please also read our [Privacy Policy](/privacy)." },
  { h2: "Your account" },
  { ul: [
    "Give accurate details and keep your password private. You're responsible for what happens in your account.",
    "If you are under 18, use OneGrasp with your parent's or guardian's permission.",
    "Schools and colleges using the portal must use students' information only to guide and support those students.",
  ] },
  { h2: "What OneGrasp is - and isn't" },
  { p: "OneGrasp's assessments, reports, roadmaps, Year Plan and AI feedback are guidance to help you explore and decide. They are not guarantees of admission, a job, a salary or exam results, and they don't replace advice from your teachers, counsellors or family. Information about exams, colleges, scholarships, jobs and laws can change - always check the official source before you act. The Workplace Stress Check is a self-check, not a medical diagnosis." },
  { h2: "Payments" },
  { p: "The price of a paid assessment is shown before you pay, with any offer running at the time. Payments are processed by Razorpay. If something went wrong with a payment, email support@onegrasp.com with your payment ID and we'll help. Spotlight services (publishing, ISBN, ISSN, writing, magazine) are quoted separately after you send a request." },
  { h2: "Using OneGrasp fairly" },
  { ul: [
    "Don't share your account, copy or resell our content, or try to get around payments.",
    "Don't upload anything unlawful, harmful or that isn't yours to share.",
    "Don't try to break, overload, scrape or misuse the service or other people's data.",
    "Use AI feedback to learn - not to hand in work that isn't your own.",
  ] },
  { h2: "Weekly Championship" },
  { p: "The Weekly Championship is free and skill-based. Taking part means you agree to its [rules](/championship/rules), including one account per person, working on your own, and the checks we make before a prize is paid." },
  { h2: "Content" },
  { p: "OneGrasp's questions, reports, lessons and other content belong to OneGrasp or its licensors. What you create - your writing, resume and projects - stays yours; you let us store and process it to provide the service. Links to other websites (courses, jobs, programmes) are for your convenience; we're not responsible for those sites." },
  { h2: "Changes and ending" },
  { p: "We may update the service and these terms; we'll tell you about significant changes. You can stop using OneGrasp and ask us to delete your account at any time ([request here](/privacy/request)). We may suspend accounts that break these terms." },
  { h2: "Liability" },
  { p: "We work hard to keep OneGrasp accurate and available, but it is provided as it is. To the extent the law allows, OneGrasp isn't liable for decisions made on the basis of its guidance or for indirect losses. Nothing here limits rights you have under Indian law that can't be limited." },
  { h2: "Law and contact" },
  { p: "These terms are governed by the laws of India. Questions or complaints: **support@onegrasp.com**, **+91 89777 60442**." },
];

/** /championship/rules - the Weekly Championship's rules (lib/championship). Keep in step with what the code does. */
export const CHAMPIONSHIP_RULES: Block[] = [
  { p: "The OneGrasp Weekly Championship is a free, skill-based contest for OneGrasp students: a new challenge every week, a leaderboard for each class group, and a cash prize for the winners. These rules apply to every week's championship, together with our [Terms of Use](/terms) and [Privacy Policy](/privacy)." },
  { h2: "Who can take part" },
  { ul: [
    "Students with a OneGrasp account registered in Class 6 to 12 or as an undergraduate. Working professionals can't enter.",
    "It's free. There is no entry fee, and taking part never depends on buying anything.",
    "One account per person. Entering with more than one account, or on someone else's behalf, can disqualify every entry involved.",
    "If you are under 18, you need your parent's or guardian's permission, and you confirm it before you start.",
    "OneGrasp staff and their families can take part for practice but can't win prizes.",
  ] },
  { h2: "How each week works" },
  { ul: [
    "Each championship has a theme (for example Maths Sprint, Logic Lock or Word Power), a number of questions and a time limit, all shown on the championship page before you start.",
    "It opens and closes at the times shown, in Indian Standard Time.",
    "Students compete in up to four groups, each with its own leaderboard and prize: Class 6–8, Class 9–10, Class 11–12 and undergraduates. The page shows which groups are open that week.",
    "Everyone in a group gets questions on the same topics at the same levels, but each student's numbers and items are their own.",
    "You get one attempt. The timer starts when you press Start and runs on our server - closing the page, losing your connection or changing devices doesn't stop it. If the page is open, your answers are sent by themselves when the time runs out. Answers that reach us more than 90 seconds after your time ends are kept but not ranked.",
    "If you start close to the closing time, your time ends when the championship closes.",
  ] },
  { h2: "Scoring and ranking" },
  { ul: [
    "One mark for each right answer. No marks are taken away for wrong or skipped answers.",
    "More right answers ranks higher. If two students have the same score, the one who took less time ranks higher; if that is also the same, the one who finished first.",
    "The leaderboard shows your first name, the first letter of your last name, your class and your score. Only signed-in OneGrasp students can see it.",
    "After a championship closes, you can see every question you had with its answer and worked solution.",
  ] },
  { h2: "Fair play" },
  { ul: [
    "Work on your own. Help from another person, AI tools, calculators, search engines or other websites isn't allowed.",
    "Don't share or post the questions while the championship is open.",
    "The test is supervised: your camera must be on for the whole test, with your face in view, and you see yourself in a corner of the screen. Nothing is recorded or sent to us - the picture stays on your device. Your browser only counts the times the camera went off or the picture went dark (for example, a covered lens), and we see that count. If the camera goes off, the questions are hidden until it's back on, and the timer keeps running.",
    "To keep it fair, we look at signals such as unusually fast answers, leaving the test page, the camera going off, and entries from the same device or network. A person checks them - a signal on its own doesn't disqualify anyone (schools and families often share a network).",
    "We may remove an entry or withhold a prize if we have good reason to believe these rules were broken. If you think we got it wrong, write to support@onegrasp.com and we'll look again.",
  ] },
  { h2: "Prizes" },
  { ul: [
    "A week's prize, if it has one, is shown on its championship page before you start - for example ₹3,000 for the winner of each class group. A week with no prize shown has no cash prize.",
    "Results are provisional until the OneGrasp team publishes them, usually within a few days of the close.",
    "Before a prize is paid we confirm the winner's identity, class and school or college. We may ask for a school or college ID card and speak to the winner (and, for under-18s, a parent or guardian) by phone or video.",
    "For winners under 18, the prize is paid to a parent's or guardian's bank account or UPI ID, with their consent.",
    "We aim to pay within 30 days of confirming a winner, by bank transfer or UPI. Prizes can't be exchanged or transferred, and any tax the law requires on winnings applies.",
    "If a winner can't be reached, or doesn't complete the checks within 14 days of being contacted, the prize may go to the next eligible student.",
  ] },
  { h2: "Announcing winners" },
  { p: "We show winners on the championship page as on the leaderboard (first name, last-name initial and class). We'll ask first - and, for under-18s, ask a parent or guardian - before using a full name, school name or photo anywhere else, such as on social media." },
  { h2: "Changes" },
  { p: "We may change, pause or cancel a week's championship - for example if something goes wrong technically. If that happens after it has opened, we'll say so on the championship page." },
  { h2: "Contact" },
  { p: "Questions about the championship or a result: **support@onegrasp.com**, **+91 89777 60442**." },
];
