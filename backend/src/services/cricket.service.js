export const teams = [
  {
    name: 'Australia',
    code: 'AUS',
    flag: 'au',
    players: [
      'Travis Head',
      'Mitchell Marsh',
      'Josh Inglis',
      'Glenn Maxwell',
      'Tim David',
      'Marcus Stoinis',
      'Matthew Wade',
      'Pat Cummins',
      'Mitchell Starc',
      'Adam Zampa',
      'Josh Hazlewood',
    ],
  },
  {
    name: 'India',
    code: 'IND',
    flag: 'in',
    players: [
      'Rohit Sharma',
      'Shubman Gill',
      'Virat Kohli',
      'Suryakumar Yadav',
      'Rishabh Pant',
      'Hardik Pandya',
      'Ravindra Jadeja',
      'Axar Patel',
      'Kuldeep Yadav',
      'Jasprit Bumrah',
      'Arshdeep Singh',
    ],
  },
]
export const buckets = ['0-5', '6-10', '11+']
export const bucketFor = (runs) => buckets[runs <= 5 ? 0 : runs <= 10 ? 1 : 2]
export const pointsFor = (bucket, runs) =>
  [10, 3, 0][Math.abs(buckets.indexOf(bucket) - buckets.indexOf(bucketFor(runs)))]
export const overs = (balls) => Math.floor(balls / 6) + '.' + (balls % 6)

// The first delivery (including a wide) locks that over.
export function nextMarket(last) {
  if (!last || last.endGame) return { game: (last?.game ?? 0) + 1, innings: 1, over: 1 }
  const { game, innings, over, endInnings } = last
  if (endInnings || over === 20)
    return innings === 1 ? { game, innings: 2, over: 1 } : { game: game + 1, innings: 1, over: 1 }
  return { game, innings, over: over + 1 }
}

export function draw(random = Math.random) {
  const n = random()
  if (n < 0.035) return 'wide'
  if (n < 0.05) return 'no-ball'
  if (n < 0.095) return 'W'
  return n < 0.36 ? 0 : n < 0.68 ? 1 : n < 0.81 ? 2 : n < 0.825 ? 3 : n < 0.945 ? 4 : 6
}

function opening(innings) {
  const team = teams[innings - 1]
  return {
    team: team.code,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    fours: 0,
    sixes: 0,
    striker: 0,
    partner: 1,
    batting: team.players.map((name) => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0 })),
    bowling: {},
  }
}

export function deliver(last, outcome = draw(), at = new Date()) {
  const game = (last?.game ?? 1) + (last?.endGame ? 1 : 0)
  const innings = !last || last.endGame ? 1 : last.endInnings ? 2 : last.innings
  const first = innings === 2 ? (last.endInnings ? last.score : last.first) : undefined
  const s = !last || last.endInnings ? opening(innings) : structuredClone(last.score)
  const over = Math.floor(s.legalBalls / 6) + 1
  const ball = (s.legalBalls % 6) + 1
  const bat = s.batting[s.striker]
  const rotation = innings === 1 ? [9, 10, 7, 8, 5] : [8, 10, 7, 9, 5]
  const bowler = teams[2 - innings].players[rotation[(over - 1) % 5]]
  const bowl = (s.bowling[bowler] ??= { balls: 0, runs: 0, wickets: 0 })
  const extra = ['wide', 'no-ball'].includes(outcome) ? outcome : null
  const legal = !extra
  const wicket = outcome === 'W' && !s.freeHit
  const runs = extra ? 1 : Number(outcome) || 0
  const swap = () => {
    ;[s.striker, s.partner] = [s.partner, s.striker]
  }
  if (extra) s.extras++
  if (extra !== 'wide') bat.balls++
  if (legal) {
    bowl.balls++
    s.legalBalls++
    bat.runs += runs
    if (runs === 4) {
      bat.fours++
      s.fours++
    }
    if (runs === 6) {
      bat.sixes++
      s.sixes++
    }
    if (wicket) {
      s.wickets++
      bowl.wickets++
      bat.out = bowler
      s.striker = s.wickets + 1
    } else if (runs % 2) swap()
    if (s.legalBalls % 6 === 0) swap()
  }
  s.freeHit = extra === 'no-ball' || Boolean(extra && s.freeHit)
  s.runs += runs
  bowl.runs += runs
  s.overs = overs(s.legalBalls)
  s.runRate = s.legalBalls ? +((s.runs * 6) / s.legalBalls).toFixed(2) : 0
  const endInnings = s.wickets === 10 || s.legalBalls === 120 || Boolean(first && s.runs > first.runs)
  const endOver = endInnings || (legal && ball === 6)
  const overRuns = (last && !last.endOver ? last.overRuns : 0) + runs
  return {
    matchId: 'demo',
    seq: (last?.seq ?? 0) + 1,
    game,
    innings,
    over,
    ball,
    batter: bat.name,
    bowler,
    runs,
    extra,
    legal,
    wicket,
    endOver,
    endInnings,
    endGame: endInnings && innings === 2,
    overRuns,
    score: s,
    first,
    at,
    ai: false,
  }
}

export function status(b) {
  const { score: s, first } = b
  if (!first)
    return b.endInnings ? 'India need ' + (s.runs + 1) + ' to win' : 'Australia chose to bat first'
  if (!b.endGame)
    return 'India need ' + (first.runs + 1 - s.runs) + ' runs from ' + (120 - s.legalBalls) + ' balls'
  if (first.runs === s.runs) return 'Match tied'
  return s.runs > first.runs
    ? 'India won by ' + (10 - s.wickets) + ' wickets'
    : 'Australia won by ' + (first.runs - s.runs) + ' runs'
}
