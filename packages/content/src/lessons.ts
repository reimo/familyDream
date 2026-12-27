import type { Lesson } from './index';

/**
 * Lesson catalogue. Ids are stable (persisted as progress keys) — never rename.
 * Amounts are play dollars. Lessons that include the '6-9' band use simpler words.
 */
export const LESSONS_DATA: Lesson[] = [
  // 1 ─────────────────────────────────────────────────────────────
  {
    id: 'needs-vs-wants',
    title: 'Needs vs Wants',
    emoji: '🛒',
    topic: 'budgeting',
    ageBands: ['6-9', '10-13'],
    minutes: 2,
    xp: 40,
    relatedFeature: 'budget',
    cards: [
      {
        title: 'Two kinds of things',
        body: 'A need is something you must have to live and be safe, like food, water, a home and warm clothes. A want is something that is nice to have, but you would be okay without it.',
        visual: null,
      },
      {
        title: 'Sort it out',
        body: 'Lunch is a need. A toy robot is a want. A winter coat is a need. A coat with sparkly glitter is a want on top of a need!',
        visual: 'needs-vs-wants',
      },
      {
        title: 'Needs come first',
        body: 'When money is limited, pay for needs first. Then you can choose which wants matter most to you.',
        visual: null,
      },
      {
        title: 'Wants are okay too',
        body: 'Wants are not bad! Picking your favorite want and saving up for it is part of the fun.',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'Which of these is a NEED?',
        choices: ['A new video game', 'Healthy food', 'A third pair of sneakers', 'Candy'],
        answerIndex: 1,
        explanation: 'Your body needs healthy food to grow and stay strong. The others are wants.',
      },
      {
        question: 'You have $10. You need lunch ($6) and want a comic ($5). What should you do first?',
        choices: ['Buy the comic', 'Buy lunch', 'Buy nothing ever', 'Borrow money for both'],
        answerIndex: 1,
        explanation: 'Needs come first. After lunch you have $4 left, so you could save up for the comic.',
      },
      {
        question: 'Is it okay to buy wants?',
        choices: ['No, never', 'Yes, after your needs are covered', 'Only if a friend has one', 'Only on birthdays'],
        answerIndex: 1,
        explanation: 'Wants are fine! Just cover your needs first and choose the wants you care about most.',
      },
    ],
  },

  // 2 ─────────────────────────────────────────────────────────────
  {
    id: 'earning-money',
    title: 'Where Money Comes From',
    emoji: '🧹',
    topic: 'earning',
    ageBands: ['6-9', '10-13', '14+'],
    minutes: 3,
    xp: 40,
    relatedFeature: 'chores',
    cards: [
      {
        title: 'Money is earned',
        body: 'Grown-ups usually get money by working at a job. People pay them because their work helps others.',
        visual: null,
      },
      {
        title: 'Your allowance',
        body: 'An allowance is money you get on a regular schedule, like $5 every week. It is practice for handling money on your own.',
        visual: null,
      },
      {
        title: 'Chores can earn more',
        body: 'Extra jobs, like washing the car or raking leaves, can earn extra money. If washing the car pays $3, doing it 4 times earns $12.',
        visual: null,
      },
      {
        title: 'A real paycheck',
        body: 'When you get a real job, some of your pay goes to taxes before it reaches you. Taxes pay for things we share, like roads and schools.',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'What is an allowance?',
        choices: ['Money you find on the ground', 'Money you get on a regular schedule', 'Money you borrow', 'A kind of tax'],
        answerIndex: 1,
        explanation: 'An allowance is money you get regularly, like every week, to practice managing money.',
      },
      {
        question: 'Raking leaves pays $4. You rake 3 times. How much did you earn?',
        choices: ['$4', '$7', '$12', '$16'],
        answerIndex: 2,
        explanation: '3 times $4 is $12. More work done means more money earned.',
      },
      {
        question: 'Why do people pay someone to do a job?',
        choices: ['Because the work helps them', 'Because money grows on trees', 'Because it is a rule', 'Because it is a game'],
        answerIndex: 0,
        explanation: 'People pay for work that is useful to them. That is how earning works.',
      },
    ],
  },

  // 3 ─────────────────────────────────────────────────────────────
  {
    id: 'saving-goals',
    title: 'Saving for a Goal',
    emoji: '🎯',
    topic: 'saving',
    ageBands: ['6-9', '10-13', '14+'],
    minutes: 3,
    xp: 50,
    relatedFeature: 'save',
    cards: [
      {
        title: 'Why save?',
        body: 'Saving means keeping some money now so you can use it later. It lets you buy bigger things and be ready for surprises.',
        visual: null,
      },
      {
        title: 'Pick a goal',
        body: 'A goal makes saving easier. Say a skateboard costs $40. That is your target!',
        visual: null,
      },
      {
        title: 'Make a plan',
        body: 'If you save $5 each week, you reach $40 in 8 weeks. Divide the price by what you save each week to see how long it takes.',
        visual: null,
      },
      {
        title: 'Save first',
        body: 'A great trick: put money into savings as soon as you get it, before you spend. What you do not see, you do not spend!',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'A game costs $30. You save $5 a week. How many weeks until you can buy it?',
        choices: ['3 weeks', '5 weeks', '6 weeks', '30 weeks'],
        answerIndex: 2,
        explanation: '$30 divided by $5 a week is 6 weeks.',
      },
      {
        question: 'What is a smart time to put money into savings?',
        choices: ['Right when you get it', 'After you spend everything', 'Only on holidays', 'Never'],
        answerIndex: 0,
        explanation: 'Saving first, before spending, makes sure saving actually happens.',
      },
      {
        question: 'Why does having a goal help you save?',
        choices: ['It makes money appear', 'It gives you a target and a reason to wait', 'It makes things cheaper', 'It does not help'],
        answerIndex: 1,
        explanation: 'A clear goal shows you how much you need and reminds you why you are waiting.',
      },
    ],
  },

  // 4 ─────────────────────────────────────────────────────────────
  {
    id: 'compound-interest',
    title: 'Money That Grows',
    emoji: '🌱',
    topic: 'interest',
    ageBands: ['6-9', '10-13', '14+'],
    minutes: 4,
    xp: 60,
    relatedFeature: 'save',
    cards: [
      {
        title: 'Interest is a thank-you',
        body: 'When you keep money in a savings account, the bank pays you a little extra. That extra money is called interest.',
        visual: null,
      },
      {
        title: 'Simple interest',
        body: 'Put $100 in at 10% simple interest and you earn $10 every year. After 3 years you have $130.',
        visual: null,
      },
      {
        title: 'Compound interest',
        body: 'With compound interest you also earn interest on your interest. $100 grows to $110, then $121, then $133.10 after 3 years.',
        visual: 'compound-vs-simple',
      },
      {
        title: 'Time is the magic ingredient',
        body: 'The longer you leave money alone, the faster compound interest grows it. Starting early is the biggest trick of all.',
        visual: 'compound-vs-simple',
      },
    ],
    quiz: [
      {
        question: 'What is interest on savings?',
        choices: ['A fee you pay to the bank', 'Extra money the bank pays you for saving', 'A type of coin', 'Money you owe'],
        answerIndex: 1,
        explanation: 'The bank pays you interest because it gets to use your money while it is saved.',
      },
      {
        question: 'With compound interest, you earn interest on…',
        choices: ['Only the money you put in', 'Your money AND the interest you already earned', 'Nothing', 'Only what you spend'],
        answerIndex: 1,
        explanation: 'Compound interest pays interest on your interest too, so your money grows faster and faster.',
      },
      {
        question: '$100 earns 10% compound interest each year. How much after 2 years?',
        choices: ['$110', '$120', '$121', '$200'],
        answerIndex: 2,
        explanation: 'Year 1: $100 + $10 = $110. Year 2: $110 + $11 = $121.',
      },
    ],
  },

  // 5 ─────────────────────────────────────────────────────────────
  {
    id: 'rule-of-72',
    title: 'The Rule of 72',
    emoji: '✖️',
    topic: 'interest',
    ageBands: ['10-13', '14+'],
    minutes: 3,
    xp: 60,
    relatedFeature: 'save',
    cards: [
      {
        title: 'A shortcut for doubling',
        body: 'Want to know how long it takes compound interest to double your money? Divide 72 by the yearly interest rate.',
        visual: 'rule-of-72',
      },
      {
        title: 'Try it',
        body: 'At 6% a year, 72 ÷ 6 = 12. So $100 becomes about $200 in 12 years, then $400 after 24 years.',
        visual: 'rule-of-72',
      },
      {
        title: 'Rate matters a lot',
        body: 'At 9% your money doubles in about 8 years. At 3% it takes about 24 years. A few percent makes a huge difference over time.',
        visual: null,
      },
      {
        title: 'It works for debt too',
        body: 'Debt at 18% interest doubles in about 4 years (72 ÷ 18) if you never pay it down. The rule of 72 can work against you.',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'Using the rule of 72, how long does money take to double at 8% a year?',
        choices: ['About 6 years', 'About 8 years', 'About 9 years', 'About 72 years'],
        answerIndex: 2,
        explanation: '72 ÷ 8 = 9, so it takes about 9 years to double.',
      },
      {
        question: 'Which rate doubles your money fastest?',
        choices: ['2%', '4%', '6%', '12%'],
        answerIndex: 3,
        explanation: 'At 12%, 72 ÷ 12 = 6 years. Higher rates double money faster.',
      },
      {
        question: 'An unpaid debt grows at 24% a year. About how long until it doubles?',
        choices: ['3 years', '6 years', '12 years', '24 years'],
        answerIndex: 0,
        explanation: '72 ÷ 24 = 3. High-interest debt can double very quickly.',
      },
    ],
  },

  // 6 ─────────────────────────────────────────────────────────────
  {
    id: 'borrowing-basics',
    title: 'Borrowing & Interest',
    emoji: '🏦',
    topic: 'borrowing',
    ageBands: ['6-9', '10-13', '14+'],
    minutes: 3,
    xp: 50,
    relatedFeature: 'borrow',
    cards: [
      {
        title: 'What is a loan?',
        body: 'A loan is money you borrow now and promise to pay back later. The Family Bank can give you a loan.',
        visual: null,
      },
      {
        title: 'Borrowing costs extra',
        body: 'Most loans charge interest. Borrow $50 at 10% for one year and you pay back $55. The extra $5 is the cost of borrowing.',
        visual: null,
      },
      {
        title: 'Payments',
        body: 'You usually pay a loan back a little at a time, in payments. Paying on time keeps your promise and builds trust.',
        visual: null,
      },
      {
        title: 'Think before you borrow',
        body: 'Ask yourself: Do I really need this now? Can I make every payment? Saving up first is often the better deal. You never have to borrow to be good with money.',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'What is a loan?',
        choices: ['Free money', 'Money you borrow and pay back later', 'Money you earn from chores', 'A savings account'],
        answerIndex: 1,
        explanation: 'A loan has to be paid back, usually with interest.',
      },
      {
        question: 'You borrow $20 and must pay back $22. What is the $2?',
        choices: ['A gift', 'Interest, the cost of borrowing', 'Your allowance', 'A savings bonus'],
        answerIndex: 1,
        explanation: 'The extra $2 is interest, what the lender charges you for using their money.',
      },
      {
        question: 'Why is it important to pay a loan on time?',
        choices: ['It is not important', 'It keeps your promise and builds trust', 'It makes the loan bigger', 'So you can skip the next one'],
        answerIndex: 1,
        explanation: 'On-time payments show lenders they can trust you, which helps you borrow later.',
      },
    ],
  },

  // 7 ─────────────────────────────────────────────────────────────
  {
    id: 'min-payment-trap',
    title: 'The Minimum Payment Trap',
    emoji: '🪤',
    topic: 'borrowing',
    ageBands: ['10-13', '14+'],
    minutes: 4,
    xp: 70,
    relatedFeature: 'borrow',
    cards: [
      {
        title: 'What is a minimum payment?',
        body: 'Credit cards let you pay just a small minimum each month. It sounds easy, but interest keeps growing on everything you have not paid.',
        visual: null,
      },
      {
        title: 'Where your payment goes',
        body: 'Owe $1,000 at 20% a year and about $16.67 of interest is added the first month. Pay only $25 and just $8.33 actually shrinks the debt.',
        visual: 'min-payment-trap',
      },
      {
        title: 'Small payment, long road',
        body: 'Paying $25 a month takes about 5½ years and over $650 in interest. Paying $100 a month clears it in about a year with roughly $100 of interest.',
        visual: 'min-payment-trap',
      },
      {
        title: 'Escape the trap',
        body: 'Pay more than the minimum, ideally the full balance every month. Then a credit card costs you no interest at all.',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'Why does paying only the minimum cost so much?',
        choices: [
          'Interest keeps growing on the unpaid balance',
          'The bank adds a fine every day',
          'Minimum payments are taxed',
          'It does not cost more',
        ],
        answerIndex: 0,
        explanation: 'Most of a small payment goes to interest, so the balance shrinks slowly and keeps collecting interest.',
      },
      {
        question: 'You owe $1,000 at 20% a year. Which plan costs the least interest?',
        choices: ['Pay $25 a month', 'Pay $50 a month', 'Pay $100 a month', 'Pay nothing for a year, then pay it all'],
        answerIndex: 2,
        explanation: 'Bigger payments shrink the balance faster, so less interest has time to build up.',
      },
      {
        question: 'How can you use a credit card without paying any interest?',
        choices: ['Pay the minimum', 'Pay the full balance every month', 'Use it only on weekends', 'Open more cards'],
        answerIndex: 1,
        explanation: 'If you pay the full statement balance by the due date, most cards charge no interest on purchases.',
      },
    ],
  },

  // 8 ─────────────────────────────────────────────────────────────
  {
    id: 'credit-scores',
    title: 'Your Credit Score',
    emoji: '📊',
    topic: 'credit',
    ageBands: ['10-13', '14+'],
    minutes: 4,
    xp: 60,
    relatedFeature: 'borrow',
    cards: [
      {
        title: 'A trust score',
        body: 'A credit score is a number that shows lenders how well you handle borrowing. Common scores run from 300 to 850, and higher is better.',
        visual: 'credit-gauge',
      },
      {
        title: 'What counts most',
        body: 'Paying on time is the biggest part, about 35%. How much of your limit you are using counts about 30%. How long you have had credit, new credit, and your mix of credit make up the rest.',
        visual: 'credit-gauge',
      },
      {
        title: 'Why it matters',
        body: 'A good score can mean lower interest rates and bigger loan limits. A low score can make borrowing cost more, or make it hard to borrow at all.',
        visual: null,
      },
      {
        title: 'Build it slowly',
        body: 'Pay every bill on time, borrow less than your limit, and be patient. Never borrowing is fine too: your score here just stays where it started, and that is not a bad score.',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'Which matters MOST for a credit score?',
        choices: ['Your age', 'Paying on time', 'How much you earn', 'Where you live'],
        answerIndex: 1,
        explanation: 'Payment history is the biggest factor, about 35% of a typical score.',
      },
      {
        question: 'What can a high credit score get you?',
        choices: ['Free money', 'Lower interest rates on loans', 'A bigger allowance', 'Nothing'],
        answerIndex: 1,
        explanation: 'Lenders trust people with high scores more, so they often offer lower rates.',
      },
      {
        question: 'Your loan limit is $100. Which helps your score more?',
        choices: ['Owing $90', 'Owing $20', 'Missing a payment', 'Opening lots of new loans at once'],
        answerIndex: 1,
        explanation: 'Using a small part of your limit (low utilization) looks responsible to lenders.',
      },
    ],
  },

  // 9 ─────────────────────────────────────────────────────────────
  {
    id: 'budget-50-30-20',
    title: 'The 50/30/20 Budget',
    emoji: '🥧',
    topic: 'budgeting',
    ageBands: ['10-13', '14+'],
    minutes: 4,
    xp: 60,
    relatedFeature: 'budget',
    cards: [
      {
        title: 'A budget is a plan',
        body: 'A budget tells your money where to go before you spend it. It helps you pay for what matters and still reach your goals.',
        visual: null,
      },
      {
        title: 'The 50/30/20 rule',
        body: 'A popular plan: 50% for needs, 30% for wants, and 20% for savings or paying off debt.',
        visual: 'budget-503020',
      },
      {
        title: 'Try it with $200',
        body: 'Earn $200 from a summer job? That is $100 for needs, $60 for wants and $40 for savings.',
        visual: 'budget-503020',
      },
      {
        title: 'Check and adjust',
        body: 'At the end of the month, compare your plan to what really happened. Overspent on wants? Adjust next month. Budgets get better with practice.',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'In the 50/30/20 rule, what is the 20% for?',
        choices: ['Wants', 'Needs', 'Savings or paying off debt', 'Taxes'],
        answerIndex: 2,
        explanation: '50% needs, 30% wants, 20% savings or debt payoff.',
      },
      {
        question: 'You earn $300. How much goes to savings with 50/30/20?',
        choices: ['$20', '$60', '$90', '$150'],
        answerIndex: 1,
        explanation: '20% of $300 is $60.',
      },
      {
        question: 'You planned $30 for wants but spent $45. What is a good next step?',
        choices: ['Give up on budgeting', 'Adjust your plan or spending next month', 'Borrow to cover it', 'Ignore it'],
        answerIndex: 1,
        explanation: 'Comparing plan vs actual and adjusting is exactly how budgets are supposed to work.',
      },
    ],
  },

  // 10 ────────────────────────────────────────────────────────────
  {
    id: 'risk-and-diversification',
    title: 'Risk & Diversification',
    emoji: '🧺',
    topic: 'investing',
    ageBands: ['10-13', '14+'],
    minutes: 5,
    xp: 80,
    relatedFeature: 'invest',
    cards: [
      {
        title: 'What is investing?',
        body: 'Investing means buying something you hope will grow in value, like a share of a company. Unlike savings, the value can go down as well as up.',
        visual: null,
      },
      {
        title: 'Risk and reward',
        body: 'Safer investments usually grow slowly. Riskier ones can grow more, but they can also drop a lot. Steady Savings Bond is calm; Rocket Stocks is a wild ride.',
        visual: 'investing-fan',
      },
      {
        title: "Don't put all your eggs in one basket",
        body: 'Diversifying means spreading money across many investments. If one has a bad year, the others can soften the fall. Index Garden holds many companies at once.',
        visual: null,
      },
      {
        title: 'Time helps',
        body: 'Prices bounce around a lot from month to month. Over many years, a diversified mix has usually grown. Money you need soon should stay somewhere safe.',
        visual: 'investing-fan',
      },
    ],
    quiz: [
      {
        question: 'What does diversification mean?',
        choices: [
          'Putting all your money in one company',
          'Spreading money across many investments',
          'Keeping money under your bed',
          'Only buying the riskiest thing',
        ],
        answerIndex: 1,
        explanation: 'Spreading your money out means one bad investment cannot sink everything.',
      },
      {
        question: 'Which is usually true about higher-risk investments?',
        choices: [
          'They always make money',
          'They can grow more, but can also lose more',
          'They never change in value',
          'They are the same as a savings account',
        ],
        answerIndex: 1,
        explanation: 'Higher possible rewards come with bigger possible losses.',
      },
      {
        question: 'You need your money in two months for a trip. Where is the best place for it?',
        choices: ['Rocket Stocks', 'Somewhere safe like savings', 'A single new company', 'Split between risky funds'],
        answerIndex: 1,
        explanation: 'Investments can drop in the short term. Money you need soon belongs somewhere safe.',
      },
    ],
  },

  // 11 ────────────────────────────────────────────────────────────
  {
    id: 'inflation-intro',
    title: 'Why Prices Go Up',
    emoji: '🎈',
    topic: 'saving',
    ageBands: ['6-9', '10-13', '14+'],
    minutes: 3,
    xp: 50,
    relatedFeature: 'save',
    cards: [
      {
        title: 'Prices creep up',
        body: 'Over time, most things slowly cost more. A treat that costs $1 today might cost more when you are grown up. This is called inflation.',
        visual: 'inflation',
      },
      {
        title: 'What it does to money',
        body: 'If prices go up 3% a year, something that costs $1.00 today costs about $1.34 in 10 years. The same money buys a little less.',
        visual: 'inflation',
      },
      {
        title: 'Hiding money is not enough',
        body: 'Money kept in a piggy bank does not grow, but prices do. Saving with interest helps your money keep up.',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'What is inflation?',
        choices: ['Prices going up over time', 'Blowing up balloons', 'Money growing in the bank', 'Prices always going down'],
        answerIndex: 0,
        explanation: 'Inflation means prices rise over time, so your money buys a bit less.',
      },
      {
        question: 'Prices go up 3% this year. A $10 toy will cost about…',
        choices: ['$7', '$10', '$10.30', '$13'],
        answerIndex: 2,
        explanation: '3% of $10 is $0.30, so it costs about $10.30.',
      },
      {
        question: 'How can you help your savings keep up with rising prices?',
        choices: ['Hide it in a sock', 'Save where it earns interest', 'Spend it all right away', 'Nothing helps'],
        answerIndex: 1,
        explanation: 'Interest helps your savings grow so they keep more of their buying power.',
      },
    ],
  },

  // 12 ────────────────────────────────────────────────────────────
  {
    id: 'giving-back',
    title: 'The Joy of Giving',
    emoji: '💝',
    topic: 'giving',
    ageBands: ['6-9', '10-13', '14+'],
    minutes: 2,
    xp: 40,
    relatedFeature: 'give',
    cards: [
      {
        title: 'Money can help others',
        body: 'Giving means using some of your money to help people, animals or places you care about.',
        visual: null,
      },
      {
        title: 'Make a give jar',
        body: 'Many people set aside a small part of what they get for giving. If you get $10 and give 10%, that is $1 for your Give jar.',
        visual: null,
      },
      {
        title: 'Choose a cause',
        body: 'Pick something you care about, like an animal shelter or a food bank. Ask a grown-up to help you check that it does good work.',
        visual: null,
      },
      {
        title: 'More than money',
        body: 'You can also give your time, your skills or things you no longer use. Every kind of giving counts.',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'You get $20 and want to give 10%. How much goes to your Give jar?',
        choices: ['$1', '$2', '$10', '$20'],
        answerIndex: 1,
        explanation: '10% of $20 is $2.',
      },
      {
        question: 'Which of these is a way to give?',
        choices: ['Donating old toys', 'Helping at a food bank', 'Giving to an animal shelter', 'All of these'],
        answerIndex: 3,
        explanation: 'You can give money, time or things. They all help.',
      },
      {
        question: 'Before giving to a cause, it is smart to…',
        choices: ['Check that it does good work', 'Give everything you have', 'Keep it a secret from everyone', 'Pick one at random'],
        answerIndex: 0,
        explanation: 'Checking a cause with a grown-up helps make sure your gift really helps.',
      },
    ],
  },

  // 13 ────────────────────────────────────────────────────────────
  {
    id: 'spotting-scams',
    title: 'Spotting Tricks and Scams',
    emoji: '🕵️',
    topic: 'safety',
    ageBands: ['6-9', '10-13', '14+'],
    minutes: 3,
    xp: 50,
    relatedFeature: null,
    cards: [
      {
        title: 'What is a scam?',
        body: 'A scam is a trick to get your money or your secrets. Scammers pretend to be someone nice: a friend, a game company, even a bank.',
        visual: null,
      },
      {
        title: 'Warning signs',
        body: 'Watch out for three things. It sounds too good to be true, like free game coins. It says hurry. It says keep it a secret.',
        visual: null,
      },
      {
        title: 'Secrets stay secret',
        body: 'Never share a password, a PIN, a code sent to a phone, or the numbers on a card. A real company will not ask you for them in a message.',
        visual: null,
      },
      {
        title: 'Stop, then tell',
        body: 'Feel rushed or unsure? Stop, do not tap anything, and show a grown-up. If you already clicked, tell them right away. You are not in trouble, and telling fast helps most.',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'A message says "You won 10,000 game coins! Type your password in the next 5 minutes." What do you do?',
        choices: ['Type it fast', 'Stop and show a grown-up', 'Send it to a friend', 'Ask for 20,000 coins'],
        answerIndex: 1,
        explanation: 'A free prize, a countdown and a password question are three warning signs at once. Stop and tell.',
      },
      {
        question: 'Who should you give your PIN to?',
        choices: ['Your best friend', 'Someone from the bank who writes to you', 'A game that asks nicely', 'No one who asks in a message'],
        answerIndex: 3,
        explanation: 'A PIN is a secret. Nobody real will ask for it in a message, not even a bank.',
      },
      {
        question: 'You clicked a strange link by mistake. What helps most?',
        choices: ['Tell a grown-up right away', 'Hide it', 'Click it again', 'Wait a week'],
        answerIndex: 0,
        explanation: 'The faster someone knows, the easier it is to fix. Everybody gets tricked sometimes.',
      },
    ],
  },

  // 14 ────────────────────────────────────────────────────────────
  {
    id: 'ads-and-wants',
    title: 'Ads Make Wants Feel Like Needs',
    emoji: '📺',
    topic: 'budgeting',
    ageBands: ['6-9', '10-13', '14+'],
    minutes: 3,
    xp: 50,
    relatedFeature: 'budget',
    cards: [
      {
        title: 'What an ad is for',
        body: 'An ad is made to get you to buy something. It can be on TV, in a game, or in a video where someone was paid to say they love a toy.',
        visual: null,
      },
      {
        title: 'Tricks ads use',
        body: 'Only today! Everyone has one! Your favorite star uses it! Ads try to make a want feel like a need, and to make you hurry.',
        visual: 'needs-vs-wants',
      },
      {
        title: 'Coins hide real money',
        body: 'Games sell gems and coins so it does not feel like spending. Ask what it costs in real money. A 500 gem hat might be $5.',
        visual: null,
      },
      {
        title: 'The waiting trick',
        body: 'Write down what you want and wait a few days. Still want it? Put it in your budget. Many wants disappear on their own.',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'What is an ad trying to do?',
        choices: ['Get you to buy something', 'Teach you math', 'Give you a present', 'Help you save'],
        answerIndex: 0,
        explanation: 'Ads can be fun to watch, but their job is to sell.',
      },
      {
        question: '100 gems cost $1. How much is a hat for 500 gems?',
        choices: ['It is free', '$1', '$5', '$500'],
        answerIndex: 2,
        explanation: '500 gems is 5 times 100 gems, so it costs 5 times $1. Gems are real money in disguise.',
      },
      {
        question: 'An ad says "Only today!" What is the smartest move?',
        choices: ['Buy it before it is gone', 'Wait a few days and see if you still want it', 'Buy two', 'Borrow money for it'],
        answerIndex: 1,
        explanation: 'Hurry is a trick. If you still want it later, you can plan for it.',
      },
    ],
  },

  // 15 ────────────────────────────────────────────────────────────
  {
    id: 'taxes-intro',
    title: 'Where Taxes Go',
    emoji: '🏛️',
    topic: 'earning',
    ageBands: ['10-13', '14+'],
    minutes: 3,
    xp: 50,
    relatedFeature: null,
    cards: [
      {
        title: 'Sharing the big costs',
        body: 'Some things are too big for one family to buy: roads, schools, firefighters, parks. People pay for them together, and that money is called tax.',
        visual: null,
      },
      {
        title: 'Tax when you earn',
        body: 'When grown-ups are paid, part of it usually goes to income tax first. Someone who earns $100 may take home around $80. The exact amount depends on where they live and how much they earn.',
        visual: null,
      },
      {
        title: 'Tax when you buy',
        body: 'Many places add sales tax in the shop. A $10 toy with 8% tax costs $10.80, so check you have a bit extra.',
        visual: null,
      },
      {
        title: 'Plan with what you keep',
        body: 'The money left after tax is called take-home pay. Grown-ups build their budget with that number, not the bigger one.',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'What do taxes help pay for?',
        choices: ['Roads and schools', 'Only toys', 'Nothing', 'The shop owner’s holiday'],
        answerIndex: 0,
        explanation: 'Taxes pay for things people share, like roads, schools and firefighters.',
      },
      {
        question: 'A game costs $20 and sales tax is 10%. What do you pay?',
        choices: ['$18', '$20', '$22', '$30'],
        answerIndex: 2,
        explanation: '10% of $20 is $2, and $20 plus $2 is $22.',
      },
      {
        question: 'Which number should a budget start from?',
        choices: ['Pay before tax', 'Take-home pay', 'What a friend earns', 'A lucky guess'],
        answerIndex: 1,
        explanation: 'You can only spend what you really receive.',
      },
    ],
  },

  // 16 ────────────────────────────────────────────────────────────
  {
    id: 'how-cards-work',
    title: 'What Happens When You Tap a Card',
    emoji: '💳',
    topic: 'credit',
    ageBands: ['10-13', '14+'],
    minutes: 4,
    xp: 60,
    relatedFeature: null,
    cards: [
      {
        title: 'Tapping is still paying',
        body: 'A card is not free money. Tapping feels easier than handing over cash, so people often spend more with a card without noticing.',
        visual: null,
      },
      {
        title: 'Debit: your money',
        body: 'A debit card takes the money from your own bank account, usually right away. When the account is empty, it should stop, though some banks charge a fee instead.',
        visual: null,
      },
      {
        title: 'Credit: borrowed money',
        body: 'A credit card is a small loan each time. Once a month you get a bill. Pay all of it by the due date and purchases usually cost nothing extra. Pay less and interest starts.',
        visual: 'min-payment-trap',
      },
      {
        title: 'Keep it safe',
        body: 'Never post a photo of a card or share its numbers or PIN. If a card is lost, tell the bank at once so they can switch it off.',
        visual: null,
      },
    ],
    quiz: [
      {
        question: 'You pay with a debit card. Whose money is it?',
        choices: ['The bank’s', 'The shop’s', 'Yours, from your account', 'Nobody’s'],
        answerIndex: 2,
        explanation: 'Debit takes money you already have. Credit is money you borrow.',
      },
      {
        question: 'How do you use a credit card without paying interest?',
        choices: ['Pay the whole bill by the due date', 'Pay the minimum', 'Pay only in summer', 'Throw the bill away'],
        answerIndex: 0,
        explanation: 'Paying the full bill on time means the loan ends before interest on purchases begins.',
      },
      {
        question: 'A card is lost. What comes first?',
        choices: ['Wait a month', 'Post about it online', 'Buy a new wallet', 'Tell the bank so they can switch it off'],
        answerIndex: 3,
        explanation: 'Once the bank switches it off, nobody else can use it.',
      },
    ],
  },
];
