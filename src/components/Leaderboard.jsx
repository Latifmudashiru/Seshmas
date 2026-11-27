import { useState } from 'react'
import { supabase } from '../supabase'
import { useStandings } from '../useStandings'
import { GAMES_TIMELINE } from '../mockData'
import Avatar from './Avatar'
import { IconTrophy } from './Icons'

function Score({ value }) {
  return (
    <span className="score">{value}</span>
  )
}

const PLACES = ['gold', 'silver', 'bronze']
const ROMAN_NUMERALS = ['I', 'II', 'III']

export default function Leaderboard({ onOpenProfile, teamsState, playerId, quizSummary = null, onOpenQuiz }) {
  const quizStatus = quizSummary?.available ? quizSummary.status : null
  const quizLive = quizStatus === 'question' || quizStatus === 'reveal'
  const quizDone = quizStatus === 'finished'
  const { ranked, loaded } = useStandings()
  const [activeSubTab, setActiveSubTab] = useState('timeline') // 'timeline' | 'standings'
  const [notice, setNotice] = useState('')

  const myTeam = teamsState?.myTeam

  // Individual and Team scores
  const addPoints = async (pid, points) => {
    await supabase.from('scores').insert({ player_id: pid, points })
  }

  async function resetAll() {
    if (!window.confirm('Reset all scores?')) return
    await supabase.from('scores').delete().not('id', 'is', null)
  }

  const sortedTeams = teamsState?.teams
    ? [...teamsState.teams].sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0))
    : []

  const topTeams = sortedTeams.slice(0, 3)
  const restTeams = sortedTeams.slice(3)

  return (
    <section className="screen">
      <header className="screen-head">
        <h1 className="screen-title-serif">Tournament Games</h1>
        <p>Party timeline, round schedule, and live standings.</p>
      </header>

      {/* Sesh Quiz entry */}
      <div className={`timeline-game-card quiz-lb-card luxury-card ${quizLive ? 'live-border' : ''}`}>
        <div className="game-card-top-row">
          <span className="game-round-pill">SESH QUIZ</span>
          <span className={`game-status-pill ${quizLive ? 'live' : quizDone ? 'completed' : 'upcoming'}`}>
            {quizLive ? 'LIVE NOW' : quizDone ? 'FINISHED' : 'READY'}
          </span>
        </div>
        <h3 className="game-card-title">Live trivia on every phone</h3>
        <p className="game-card-type">Correct answer 5 pts + up to 5 speed bonus Â· counts for your team</p>
        <button type="button" className="btn-luxury-outline quiz-card-btn" onClick={() => onOpenQuiz?.()}>
          {quizLive ? 'Join now' : 'Open Sesh Quiz'}
        </button>
      </div>

      {/* Sub Navigation Bar */}
      <div className="games-subnav-bar">
        <button
          type="button"
          className={`games-subnav-btn ${activeSubTab === 'timeline' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('timeline')}
        >
          Game Timeline
        </button>
        <button
          type="button"
          className={`games-subnav-btn ${activeSubTab === 'standings' ? 'active' : ''}`}
          onClick={() => setActiveSubTab('standings')}
        >
          Leaderboard Standings
        </button>
      </div>

      {notice && <div className="team-toast-banner">{notice}</div>}

      {/* 1. TIMELINE OF GAMES */}
      {activeSubTab === 'timeline' && (
        <div className="games-timeline-container">
          <div className="timeline-intro luxury-card">
            <span className="brand-presents-text">GALA ITINERARY</span>
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', color: 'var(--gold-light)' }}>
              Tournament Rounds
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: 4 }}>
              Teams compete across 5 rounds. Losers may invoke the Forfeit Shot clause to claw back lost points.
            </p>
          </div>

          <div className="timeline-cards-list">
            {GAMES_TIMELINE.map((game) => {
              const isLive = game.status === 'live'
              const isDone = game.status === 'completed'

              return (
                <div
                  key={game.id}
                  className={`timeline-game-card luxury-card ${isLive ? 'live-border' : ''}`}
                >
                  <div className="game-card-top-row">
                    <span className="game-round-pill">{game.round}</span>
                    <span className={`game-status-pill ${game.status}`}>
                      {isLive ? 'LIVE NOW' : isDone ? 'COMPLETED' : game.scheduledTime}
                    </span>
                  </div>

                  <h3 className="game-card-title">{game.title}</h3>
                  <p className="game-card-type">{game.type} Â· Worth {game.points} Points</p>

                  <div className="game-card-footer">
                    {isDone && (
                      <span className="game-winner-text">
                        Winner: <strong className="text-gold">{game.winner}</strong>
                      </span>
                    )}
                    {isLive && (
                      <span className="game-live-text">
                        Round active Â· Forfeit window open
                      </span>
                    )}
                    {!isDone && !isLive && (
                      <span className="game-upcoming-text">
                        Scheduled for {game.scheduledTime}
                      </span>
                    )}
                    <span className="game-forfeits-tag">
                      {game.forfeitsCount} Forfeits
                    </span>
                  </div>

                  <p className="game-note-subtext">{game.note}</p>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* 2. LEADERBOARD STANDINGS */}
      {activeSubTab === 'standings' && (
        <div className="standings-screen-container">
          {sortedTeams.length === 0 ? (
            <div className="luxury-card" style={{ padding: '36px 20px', textAlign: 'center', marginTop: 12 }}>
              <IconTrophy size={36} style={{ opacity: 0.4, margin: '0 auto 12px', display: 'block', color: 'var(--gold)' }} />
              <h3 style={{ fontFamily: 'var(--font-heading)', color: 'var(--gold-light)', fontSize: '18px', marginBottom: '6px' }}>
                No Teams Configured
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '13px', margin: 0 }}>
                Teams have not been set up or assigned yet.
              </p>
            </div>
          ) : (
            <>
              {/* Podium for Top 3 Teams */}
              {topTeams.length > 0 && (
                <div className="podium">
                  {topTeams.map((team, i) => (
                    <div className={`pod pod-${i + 1} ${PLACES[i]}`} key={team.id}>
                      <div className="pod-who" style={{ cursor: 'default' }}>
                        <div
                          style={{
                            width: i === 0 ? 56 : 46,
                            height: i === 0 ? 56 : 46,
                            borderRadius: '50%',
                            backgroundColor: team.color,
                            display: 'grid',
                            placeItems: 'center',
                            border: '2px solid rgba(255,255,255,0.4)',
                            boxShadow: `0 4px 14px ${team.color}66`,
                            marginBottom: 6,
                          }}
                        >
                          <span style={{ fontSize: i === 0 ? '22px' : '18px', color: '#0A0506', fontWeight: 800, fontFamily: 'var(--font-heading)' }}>
                            {team.name.charAt(0)}
                          </span>
                        </div>
                        <strong className="pod-name" style={{ color: team.color, fontFamily: 'var(--font-heading)' }}>
                          {team.name}
                        </strong>
                      </div>
                      <div className="pod-block">
                        <span className="pod-place">{ROMAN_NUMERALS[i]}</span>
                        <Score value={team.totalPoints || 0} />
                        <span className="pod-pts">PTS</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Rest of the teams */}
              {restTeams.length > 0 && (
                <div className="list">
                  {restTeams.map((team, idx) => (
                    <div className="rank-row" key={team.id}>
                      <span className="rank-num">{idx + 4}</span>
                      <div className="rank-who" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: '50%',
                            backgroundColor: team.color,
                            flexShrink: 0,
                          }}
                        />
                        <strong style={{ color: team.color }}>{team.name}</strong>
                      </div>
                      <Score value={team.totalPoints || 0} />
                    </div>
                  ))}
                </div>
              )}

              {/* Full Roster Breakdown */}
              <div className="team-standings-card luxury-card" style={{ marginTop: 20 }}>
                <div className="team-standings-head">
                  <IconTrophy size={18} />
                  <span className="brand-presents-text" style={{ fontSize: '11px' }}>
                    ALLIANCE ROSTER POINTS
                  </span>
                </div>
                <div className="team-scores-stack">
                  {sortedTeams.map((t, idx) => (
                    <div key={t.id} className="team-score-line">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className="team-rank-digit">{idx + 1}</span>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: t.color }} />
                        <strong style={{ color: t.color }}>{t.name}</strong>
                        <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                          ({t.memberCount || 0} members)
                        </span>
                      </div>
                      <span className="team-score-pill" style={{ color: t.color, borderColor: `${t.color}55` }}>
                        {t.totalPoints || 0} PTS
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  )
}
