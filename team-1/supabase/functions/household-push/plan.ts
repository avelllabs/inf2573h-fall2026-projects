// Who hears about what their housemates added to a shared fridge today. Pure, so it's easy to test.
// One push per person per day at most, only for food someone ELSE added, and never for solo fridges.

export interface Added {
  household_id: string;
  added_by: string;
  name: string;
}

export interface Member {
  household_id: string;
  user_id: string;
}

export interface HouseholdPush {
  user_id: string;
  title: string;
  body: string;
}

export function planHouseholdPushes(added: Added[], members: Member[], names: Map<string, string>): HouseholdPush[] {
  const out: HouseholdPush[] = [];
  const byHousehold = new Map<string, Added[]>();
  for (const a of added) byHousehold.set(a.household_id, [...(byHousehold.get(a.household_id) ?? []), a]);

  for (const m of members) {
    const others = (byHousehold.get(m.household_id) ?? []).filter((a) => a.added_by !== m.user_id);
    if (!others.length) continue;
    const adders = [...new Set(others.map((a) => a.added_by))];
    const who = adders.length === 1 ? names.get(adders[0]) ?? 'A housemate' : 'Your housemates';
    const unique = [...new Set(others.map((a) => a.name.trim()).filter(Boolean))];
    const shown = unique.slice(0, 3).join(', ');
    const more = unique.length > 3 ? ` and ${unique.length - 3} more` : '';
    out.push({
      user_id: m.user_id,
      title: `${who} stocked the fridge`,
      body: `${unique.length} new: ${shown}${more}. Check what to use first.`,
    });
  }
  return out;
}
