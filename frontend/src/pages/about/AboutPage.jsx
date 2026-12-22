import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Users, PiggyBank, CalendarRange, HandCoins, Gift, ShieldCheck, Banknote, CalendarCheck } from 'lucide-react';
import useAuth from '../../hooks/useAuth';
import { getAbout } from '../../services/aboutApi';
import { formatPeso } from '../../utils/format';
import { cardClass, linkClass, primaryButton } from '../../utils/styles';

const DEVELOPER_URL = 'https://profile-orpin-kappa-55.vercel.app/';
const MODERATORS = ['Ms. Jenny Abante', 'Mrs. Nerissa Leonidas'];

// What each role can do: [title, page, text]. The pages themselves are protected by the backend.
const MEMBER_FEATURES = [
  ['Dashboard', '/', 'See what you have contributed, your next cutoff and your next loan payment.'],
  ['Pay by QR', '/pay', 'Get the QR code and account details for paying your contribution or loan.'],
  ['Contribution Monitoring', '/my/contributions', 'Check which cutoffs are paid, partly paid or missed.'],
  ['Contribution History', '/my/contributions/history', 'See every contribution payment. Click a receipt number to download the receipt.'],
  ['Apply for a Loan', '/my/loans/apply', 'Send a loan application to the officers.'],
  ['My Loans', '/my/loans', 'Follow your applications, payment schedule and remaining balance.'],
  ['My Transactions', '/my/transactions', 'See all your payments and loans in one list, and download your statement of account.'],
  ['My Profile', '/profile', 'Update your contact number, email and address.'],
];
const STAFF_FEATURES = [
  ['Dashboard', '/', 'See the total balance, what needs action, and the money received by payment method.'],
  ['Pay by QR', '/pay', 'Show members the accounts they can pay to. An Admin adds and changes the cards.'],
  ['Members', '/members', 'Register members and update their details. Open a member to record an advance payment or download their statement.'],
  ['Contribution Monitoring', '/contributions', 'See who has paid each cutoff and record payments.'],
  ['Contribution Records', '/contributions/records', 'Find any contribution payment and download its receipt.'],
  ['Loans', '/loans', 'Register and release loans, and record repayments.'],
  ['Loan Applications', '/loans/applications', 'Approve or reject the applications members send.'],
  ['Reports', '/reports', 'Run contribution, loan and financial reports, and download them as PDF or Excel.'],
  ['Year-end Payout', '/cycles/payout', 'See each member’s contributions, dividend and payout. An Admin closes the cycle.'],
  ['Audit Logs', '/audit-logs', 'See who changed what, and when.'],
];
const ADMIN_FEATURES = [
  ['User Accounts', '/settings/users', 'Add officers, reset their passwords, and turn accounts on or off.'],
  ['Cash Ledger', '/cash', 'See all money in and out, and record other cash entries.'],
  ['Backups', '/settings/backups', 'Download a full copy of the database. Do this every week.'],
  ['Fresh Start', '/settings/fresh-start', 'Delete all money records to start over. This cannot be undone, so download a backup first.'],
];

const QUESTIONS = [
  ['I forgot my password. What do I do?', 'Ask an officer to reset it for you. You will choose a new password the next time you sign in.'],
  ['Why was I signed out?', 'For your safety, the system signs you out after 30 minutes without activity.'],
  ['Why is the first visit slow?', 'The server sleeps when nobody is using it. The first visit after that can take up to a minute.'],
  ['I paid, but my payment is not showing.', 'An officer has to record each payment. Ask them to check it, and keep your proof of payment.'],
  ['What do the contribution statuses mean?', 'Paid: the full amount was received. Partial: only part of it was received. Pending: not paid yet, and not yet past due. No Contribution: the due date passed without a payment, or an officer marked it.'],
];

function FeatureList({ title, items, linked }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-gold-700 dark:text-gold-300">{title}</h3>
      <ul className="mt-2 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {items.map(([name, to, text]) => (
          <li key={to} className="text-sm">
            {linked ? <Link to={to} className={linkClass}>{name}</Link>
              : <span className="font-medium text-slate-900 dark:text-white">{name}</span>}
            <p className="mt-0.5 text-slate-600 dark:text-slate-300">{text}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

// What Amity Velora is. Public: shown inside the app when signed in, and on its own before.
export default function AboutPage() {
  const { user } = useAuth();
  const [headValue, setHeadValue] = useState(null);
  useEffect(() => {
    getAbout().then((d) => setHeadValue(d.head_value)).catch(() => setHeadValue(null));
  }, []);

  const perHead = headValue ? formatPeso(headValue) : 'a fixed amount';
  const topics = [
    [PiggyBank, 'Contributions',
      `Each member chooses a number of Heads. Every cutoff (the 15th and the end of the month), they contribute ${perHead} per Head. Heads can be changed until 30 January; after that they are locked until the cycle ends.`],
    [Banknote, 'Paying',
      'Pay an officer by Cash, GCash, MariBank or Bank Transfer. Pay by QR shows the accounts. Pay in your own GCash or bank app, then send your proof of payment: it shows here after an officer records it.'],
    [CalendarCheck, 'Advance payments',
      'Members may pay ahead, up to the whole year: either the next cutoffs, or only December. One receipt lists every cutoff the payment covers.'],
    [CalendarRange, 'The yearly cycle',
      'A cycle runs from 1 January to 15 December. December’s two cutoffs are due on 30 November, and each member may pay them in any earlier month.'],
    [HandCoins, 'Loans',
      'Members can apply online for a loan from the group’s own fund. The officers approve or reject it, and each loan has its own payment schedule. The interest earned on loans belongs to all members.'],
    [Gift, 'Year-end payout',
      'At the end of the cycle each member receives what they contributed plus a dividend. The dividend is the total loan interest ÷ all members’ Heads × the member’s own Heads. Any unpaid loan balance is deducted.'],
    [ShieldCheck, 'Transparency',
      'Every payment gets a receipt and every change is recorded. A voided payment stays on record, and its receipt prints VOID. Members can see their own contributions and loans at any time.'],
  ];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.3em] text-gold-700 dark:text-gold-300">About</p>
        <h1 className="mt-1 text-3xl">What is Amity Velora?</h1>
        <p className="mt-3 text-slate-600 dark:text-slate-300">
          Amity Velora is our cooperative&apos;s contribution and loan system. Members save together, borrow from
          the group&apos;s own fund, and share the interest at the end of each year.
        </p>
      </div>

      <section className={`${cardClass} space-y-5`} aria-label="How it works">
        {topics.map(([Icon, title, text]) => (
          <div key={title} className="flex gap-4">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200" aria-hidden="true">
              <Icon className="h-[1.1rem] w-[1.1rem]" strokeWidth={1.8} />
            </span>
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white">{title}</h2>
              <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{text}</p>
            </div>
          </div>
        ))}
      </section>

      <section className={`${cardClass} space-y-5`} aria-labelledby="about-features">
        <h2 id="about-features" className="text-xl">What you can do here</h2>
        {(!user || user.role === 'member') && <FeatureList title="Members" items={MEMBER_FEATURES} linked={Boolean(user)} />}
        {['admin', 'moderator'].includes(user?.role) && <FeatureList title="Moderators and Admins" items={STAFF_FEATURES} linked />}
        {user?.role === 'admin' && <FeatureList title="Admins only" items={ADMIN_FEATURES} linked />}
      </section>

      <section className={cardClass} aria-labelledby="about-questions">
        <h2 id="about-questions" className="text-xl">Common questions</h2>
        <div className="mt-2 divide-y divide-slate-200 dark:divide-slate-700">
          {QUESTIONS.map(([question, answer]) => (
            <details key={question} className="py-3 text-sm">
              <summary className="cursor-pointer font-medium text-slate-900 dark:text-white">{question}</summary>
              <p className="mt-2 text-slate-600 dark:text-slate-300">{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className={cardClass} aria-label="Moderators">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
            <Users className="h-4 w-4 text-gold-700 dark:text-gold-300" aria-hidden="true" /> Moderators
          </h2>
          <ul className="mt-2 space-y-1 text-sm text-slate-700 dark:text-slate-200">
            {MODERATORS.map((name) => <li key={name}>{name}</li>)}
          </ul>
        </section>
        <section className={cardClass} aria-label="Developer">
          <h2 className="font-semibold text-slate-900 dark:text-white">Developer</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Built and maintained by the developer.</p>
          <a href={DEVELOPER_URL} target="_blank" rel="noopener noreferrer" className={`${primaryButton} mt-3`}>
            FOR MORE INFO
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </section>
      </div>
    </div>
  );
}
