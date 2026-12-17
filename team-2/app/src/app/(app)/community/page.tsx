"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { Avatar } from "@/components/AccountMenu";
import { LilyArt } from "@/components/LilyArt";
import { PersonAvatar } from "@/components/PersonAvatar";
import { plantState, stageLabel } from "@/components/Plant";
import { ShareGarden } from "@/components/ShareGarden";
import { WaterPlant } from "@/components/WaterPlant";
import { WeeklyReview } from "@/components/WeeklyReview";
import { SAMPLE_TEAM_NAMES, SAMPLE_TEAMMATES } from "@/lib/community";
import { forgetJoin, pendingJoin } from "@/lib/join";
import { HILL_BACK, HILL_FRONT } from "@/lib/garden-card";
import { samplePlant } from "@/lib/sample";
import { useBloom } from "@/lib/store";

// Where each flower stands in the shared garden: across, down (both %), and size. Further back is higher and smaller.
// Each row stands in the gaps of the row in front, so no flower hides another.
const SPOTS = [
  [18, 92, 92], [50, 95, 96], [82, 92, 92], [34, 76, 74], [66, 76, 74], [42, 57, 58], [26, 58, 56], [74, 58, 56],
  [5, 77, 66], [95, 77, 66], [58, 54, 46], [10, 54, 46], [90, 54, 46], [27, 97, 70], [73, 97, 70], [9, 97, 64],
];

const noSubscribe = () => () => {};

// Team up on one garden, and see the week. The weekly review is real; team gardens are a prototype
// until there's a shared backend, and the page says so.
export default function CommunityPage() {
  const { data, updateSettings, playEffect } = useBloom();
  const [gardenName, setGardenName] = useState("");
  const [friend, setFriend] = useState("");
  const flowerList = useRef<HTMLUListElement>(null);
  const team = data.settings.teamGarden ?? null;
  // A garden invite opened on /join, kept through sign-in in this tab
  const invitedTo = useSyncExternalStore(noSubscribe, pendingJoin, () => null);
  const [inviteDone, setInviteDone] = useState(false);
  const invite = inviteDone || !invitedTo ? null : invitedTo;
  const cheered = data.settings.cheered ?? [];
  const mine = data.ideas.filter((i) => i.status !== "composted");
  const planted = team ? mine.filter((i) => team.ideaIds.includes(i.id)) : [];
  const notPlanted = team ? mine.filter((i) => !team.ideaIds.includes(i.id)) : [];
  const total = planted.length + SAMPLE_TEAMMATES.length;
  const inBloom = planted.filter((i) => i.status === "bloomed").length + SAMPLE_TEAMMATES.filter((f) => f.status === "bloomed").length;

  const scene = [
    ...SAMPLE_TEAMMATES.map((f) => ({ key: f.id, who: f.author, title: f.title, plant: samplePlant(f.id, f.color, f.status, f.steps, f.done) })),
    ...planted.map((i) => ({ key: i.id, who: "You", title: i.title, plant: { idea: i, steps: data.steps } })),
  ].slice(0, SPOTS.length);

  function toggleCheer(id: string) {
    const on = cheered.includes(id);
    if (!on) playEffect("cheer");
    updateSettings({ cheered: on ? cheered.filter((c) => c !== id) : [...cheered, id] });
  }

  function createGarden(e: React.FormEvent) {
    e.preventDefault();
    if (!gardenName.trim()) return;
    updateSettings({ teamGarden: { name: gardenName.trim(), startedAt: new Date().toISOString(), invited: [], ideaIds: [] } });
    setGardenName("");
  }

  function answerInvite(join: boolean) {
    if (join && invite && team?.name !== invite) {
      updateSettings({ teamGarden: { name: invite, startedAt: new Date().toISOString(), invited: [], ideaIds: [], host: "A friend" } });
    }
    forgetJoin();
    setInviteDone(true);
  }

  function inviteFriend(e: React.FormEvent) {
    e.preventDefault();
    const name = friend.trim();
    if (!team || !name || team.invited.includes(name)) return;
    updateSettings({ teamGarden: { ...team, invited: [...team.invited, name] } });
    setFriend("");
  }

  return (
    <div className="page community">
      <header className="page-head community-head">
        <h1 className="h1">Grow together</h1>
        <p className="sub">Team up on a garden, and look back on your week.</p>
      </header>

      {invite && (
        <section className="join-card" aria-labelledby="join-h">
          <h2 id="join-h" className="h2">{team?.name === invite ? <>You&apos;re in <span data-replay-private>{invite}</span></> : <>Join <span data-replay-private>{invite}</span>?</>}</h2>
          <p className="community-note">
            A friend invited you to this garden. Team gardens are a preview: joining sets it up here with sample teammates, and shared
            gardens aren&apos;t connected yet, so your friend won&apos;t see your flowers.{team && team.name !== invite && <> Joining leaves <span data-replay-private>{team.name}</span>.</>}
          </p>
          <div className="join-actions">
            {team?.name !== invite && <button type="button" className="btn lp-btn-pink" onClick={() => answerInvite(true)}>Join garden</button>}
            <button type="button" className="btn btn-ghost" onClick={() => answerInvite(false)}>{team?.name === invite ? "OK" : "Not now"}</button>
          </div>
        </section>
      )}

      {!team ? (
        <section className="community-invite" aria-labelledby="team-h">
          <div className="community-invite-copy">
            <h2 id="team-h" className="h2">Grow a garden together</h2>
            <p>Team up with friends on one shared garden. Everyone&apos;s flowers grow side by side, and you can cheer each other on.</p>
            <form className="community-invite-form" onSubmit={createGarden}>
              <label htmlFor="team-name" className="sr-only">Name your garden</label>
              <input id="team-name" className="input" value={gardenName} maxLength={40} placeholder="Name your garden" onChange={(e) => setGardenName(e.target.value)} />
              <button type="submit" className="btn lp-btn-pink">Create garden</button>
            </form>
          </div>
          <div className="community-invite-art" aria-hidden="true"><LilyArt className="lp-art-svg" /></div>
        </section>
      ) : (
        <section className="community-section" aria-labelledby="team-h">
          <div className="team-scene" role="group" aria-labelledby="team-h">
            <svg className="team-land" viewBox="0 0 1000 420" preserveAspectRatio="none" aria-hidden="true">
              <path className="team-hill-back" d={HILL_BACK} />
              <path className="team-hill-front" d={HILL_FRONT} />
            </svg>
            <span className="team-sun" aria-hidden="true" />
            <div className="team-scene-text">
              <h2 id="team-h" className="h2">{team.name}</h2>
              <p className="team-count">{total} {total === 1 ? "flower" : "flowers"} together, {inBloom} in bloom</p>
            </div>
            <ul ref={flowerList} className="team-flowers" aria-label={`Flowers in ${team.name}`}>
              {scene.map((flower, i) => {
                const [x, y, size] = SPOTS[i];
                return (
                  <li key={flower.key} className="team-flower" style={{ left: `${x}%`, top: `${y}%`, zIndex: y }} title={`${flower.title} · ${flower.who}`}>
                    <WaterPlant idea={flower.plant.idea} steps={flower.plant.steps} size={size} />
                    <span className="team-chip">{flower.who === "You" ? <Avatar size={24} /> : <PersonAvatar name={flower.who} size={24} />}</span>
                    <span className="sr-only">{flower.title}, by {flower.who}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="team-share">
            <p className="community-note">Team gardens are a preview. The teammates here are samples, and no invites are sent yet.</p>
            <ShareGarden
              startedAt={team.startedAt}
              friends={[...team.invited, ...SAMPLE_TEAM_NAMES]}
              detail={`${team.name} · ${total} ${total === 1 ? "flower" : "flowers"}, ${inBloom} in bloom`}
              getFlowers={() => [...(flowerList.current?.querySelectorAll<SVGSVGElement>(".water-plant") ?? [])].map((svg, i) => ({ svg, x: SPOTS[i][0], y: SPOTS[i][1], size: SPOTS[i][2] }))}
            />
          </div>

          <div className="team-people">
            <ul className="team-members" aria-label="Who's in this garden">
              <li><Avatar size={44} /><span className="team-member-name">You</span></li>
              {/* The note above says these teammates are samples, and the list below labels each one */}
              {SAMPLE_TEAM_NAMES.map((name) => <li key={name} title={`${name} (sample)`}><PersonAvatar name={name} /><span className="team-member-name">{name}<span className="sr-only"> (sample)</span></span></li>)}
              {team.invited.map((name) => <li key={`invited-${name}`} className="is-invited" title={name}><PersonAvatar name={name} /><span className="team-member-name">{name}</span><span className="team-status">Invited</span></li>)}
            </ul>
            <form className="team-invite" onSubmit={inviteFriend}>
              <label htmlFor="team-friend" className="sr-only">Friend&apos;s name</label>
              <input id="team-friend" value={friend} maxLength={40} placeholder="Friend's name" onChange={(e) => setFriend(e.target.value)} />
              <button type="submit" className="link">Invite</button>
            </form>
          </div>

          <div className="community-block">
            <h3 className="h2">Who&apos;s growing what</h3>
            <ul className="community-list">
              {planted.map((idea) => {
                const { stage, resting } = plantState(idea, data.steps);
                return (
                  <li key={idea.id} className="is-mine">
                    <span className="community-list-art"><WaterPlant idea={idea} steps={data.steps} size={44} /></span>
                    <span className="community-list-text">
                      <span className="community-list-title">{idea.title}</span>
                      <span className="community-label"><span>You</span><span>{stageLabel(stage, resting)}</span></span>
                    </span>
                    <button type="button" className="link quiet" aria-label={`Remove "${idea.title}" from ${team.name}`} onClick={() => updateSettings({ teamGarden: { ...team, ideaIds: team.ideaIds.filter((id) => id !== idea.id) } })}>Remove</button>
                  </li>
                );
              })}
              {SAMPLE_TEAMMATES.map((flower) => {
                const on = cheered.includes(flower.id);
                const plant = samplePlant(flower.id, flower.color, flower.status, flower.steps, flower.done);
                return (
                  <li key={flower.id}>
                    <span className="community-list-art"><WaterPlant idea={plant.idea} steps={plant.steps} size={44} /></span>
                    <span className="community-list-text">
                      <span className="community-list-title">{flower.title}</span>
                      <span className="community-label">
                        <span>{flower.author}</span>
                        <span>{flower.status === "bloomed" ? "In bloom" : `${flower.done} of ${flower.steps} steps`}</span>
                        <span className="community-sample">Sample</span>
                      </span>
                    </span>
                    <button type="button" className={`btn btn-sm cheer ${on ? "on" : ""}`} aria-pressed={on} onClick={() => toggleCheer(flower.id)}>
                      <span>{on ? "Cheered" : "Cheer"}</span>
                      <span className="cheer-n">{flower.cheers + (on ? 1 : 0)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {notPlanted.length > 0 && (
            <details className="team-add">
              <summary>Add your projects to this garden <span className="team-status">{notPlanted.length}</span></summary>
              <ul className="community-list">
                {notPlanted.map((idea) => {
                  const { stage, resting } = plantState(idea, data.steps);
                  return (
                    <li key={idea.id}>
                      <span className="community-list-art"><WaterPlant idea={idea} steps={data.steps} size={44} /></span>
                      <span className="community-list-text">
                        <span className="community-list-title">{idea.title}</span>
                        <span className="community-label"><span>{stageLabel(stage, resting)}</span></span>
                      </span>
                      <button type="button" className="link" aria-label={`Add "${idea.title}" to ${team.name}`} onClick={() => updateSettings({ teamGarden: { ...team, ideaIds: [...team.ideaIds, idea.id] } })}>Add</button>
                    </li>
                  );
                })}
              </ul>
            </details>
          )}

          <button type="button" className="link quiet team-leave" onClick={() => updateSettings({ teamGarden: undefined })}>Leave garden</button>
        </section>
      )}

      <WeeklyReview team={team ? { name: team.name, others: SAMPLE_TEAMMATES.map((f) => ({ name: f.author, steps: f.stepsThisWeek, sample: true })) } : undefined} />
    </div>
  );
}
