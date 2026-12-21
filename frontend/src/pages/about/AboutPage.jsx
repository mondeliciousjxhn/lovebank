import { useEffect, useState } from 'react';
import { ExternalLink, Users, PiggyBank, CalendarRange, HandCoins, Gift, ShieldCheck } from 'lucide-react';
import { getAbout } from '../../services/aboutApi';
import { formatPeso, MONTHS } from '../../utils/format';
import { cardClass, primaryButton } from '../../utils/styles';

const DEVELOPER_URL = 'https://profile-orpin-kappa-55.vercel.app/';
const MODERATORS = ['Ms. Jenny Abante', 'Mrs. Nerissa Leonidas'];

// What Amity Velora is. Public: shown inside the app when signed in, and on its own before.
export default function AboutPage() {
  const [headValue, setHeadValue] = useState(null);
  const [decemberMonth, setDecemberMonth] = useState(null);
  useEffect(() => {
    getAbout().then((d) => { setHeadValue(d.head_value); setDecemberMonth(d.december_month); }).catch(() => setHeadValue(null));
  }, []);

  const perHead = headValue ? formatPeso(headValue) : 'a fixed amount';
  const topics = [
    [PiggyBank, 'Contributions',
      `Each member chooses a number of Heads. Every cutoff (the 15th and the end of the month), they contribute ${perHead} per Head. Members may also pay in advance, up to the whole year.`],
    [CalendarRange, 'The yearly cycle',
      `A cycle runs from 1 January to 15 December. December’s two cutoffs are paid early, together with ${decemberMonth ? `the two ${MONTHS[decemberMonth - 1]} cutoffs` : 'the cutoffs of an earlier month'}.`],
    [HandCoins, 'Loans',
      'Members can apply for a loan from the group’s own fund. The interest earned on loans belongs to all members.'],
    [Gift, 'Year-end payout',
      'At the end of the cycle each member receives what they contributed plus their share of the interest, by Heads. Any unpaid loan balance is deducted from it.'],
    [ShieldCheck, 'Transparency',
      'Every payment gets a receipt, every change is recorded, and members can see their own contributions and loans at any time.'],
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
