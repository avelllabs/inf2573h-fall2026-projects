// A sponsored recipe in the Recipes list, and the sponsor note on its recipe page. It is built like the
// regular recipe card, with the ad disclosed at the top and the sponsor's product at the bottom, so it
// reads as part of the list. Two styles: a grocery store's recipe, or a creator's recipe made with a
// brand (switched off for now in lib/sponsored.ts).
import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { logoXml, SPONSOR_LOGOS } from '@/assets/sponsorLogos';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import { PixelButton } from '@/components/ui';
import { QUEST_BONUS_XP } from '@/lib/gamification';
import { posthog } from '@/lib/posthog';
import { sponsorProps, type Sponsor, type SponsoredMatch } from '@/lib/sponsored';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles, useTheme } from '@/theme/theme';
import { daysUntil, type FridgeItem } from '@/types/fridge';

function dayBadge(item: FridgeItem) {
  const d = daysUntil(item.expiryDate);
  if (d < 0) return { label: 'OVERDUE', bg: colors.todayBadgeBg };
  if (d === 0) return { label: 'TODAY', bg: colors.todayBadgeBg };
  if (d === 1) return { label: '1 DAY', bg: colors.urgentBadgeBg };
  return { label: `${d} DAYS`, bg: d <= 3 ? colors.expiringBadgeBg : colors.freshBadgeBg };
}

function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

// Ads carry the same red SPONSORED badge in every theme, so they never pass for the app's own UI. The
// store's logo sits beside it on the card itself; a store without a logo shows its name in bold.
const AD_RED = '#D32F2F';
const LOGO_HEIGHT = 16;

function Disclosure({ sponsor, myStore }: { sponsor: Sponsor; myStore?: boolean }) {
  const dark = useTheme().dark;
  const creator = sponsor.creator;
  const logo = !creator && sponsor.logo ? SPONSOR_LOGOS[sponsor.logo] : undefined;
  return (
    <View
      style={styles.bar}
      accessible
      accessibilityLabel={creator ? `Sponsored. As seen on ${creator.platform}, ${creator.handle}` : `Sponsored by ${sponsor.brand}${myStore ? ', one of your stores' : ''}`}
    >
      <View style={styles.badge}>
        <Text style={styles.badgeText}>{creator ? `AS SEEN ON ${creator.platform.toUpperCase()}` : 'SPONSORED'}</Text>
      </View>
      {logo ? (
        <SvgXml xml={logoXml(sponsor.logo!, dark)} height={LOGO_HEIGHT} width={LOGO_HEIGHT * logo.ratio} />
      ) : (
        <Text style={styles.barSponsor} numberOfLines={1}>
          {creator ? creator.handle : sponsor.brand}
        </Text>
      )}
      <View style={styles.barFill} />
      {myStore ? (
        <Text style={styles.barMine} numberOfLines={1}>
          Your store
        </Text>
      ) : null}
    </View>
  );
}

function CreatorRow({ creator, brand }: { creator: NonNullable<Sponsor['creator']>; brand: string }) {
  return (
    <View style={styles.creatorRow}>
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{initials(creator.name)}</Text>
      </View>
      <View style={styles.creatorText}>
        <Text style={styles.creatorName} numberOfLines={1}>
          {creator.name}
        </Text>
        <Text style={styles.creatorHandle} numberOfLines={2}>
          Paid partnership with {brand}
        </Text>
      </View>
    </View>
  );
}

function ProductStrip({ sponsor }: { sponsor: Sponsor }) {
  const product = sponsor.product;
  const where = sponsor.kind === 'store' ? `AT ${sponsor.brand.toUpperCase()}` : 'PRODUCT';
  return (
    <View style={styles.product} accessibilityLabel={`Featured ${where.toLowerCase()}: ${product.name}. ${product.pitch}`}>
      <PixelFoodArt category={product.category} name={product.art} size={30} />
      <View style={styles.productText}>
        <Text style={styles.productLabel}>FEATURED {where}</Text>
        <Text style={styles.productName} numberOfLines={1}>
          {product.name}
        </Text>
        <Text style={styles.productPitch} numberOfLines={2}>
          {product.pitch}
        </Text>
      </View>
    </View>
  );
}

export function SponsoredRecipeCard({ sponsored }: { sponsored: SponsoredMatch }) {
  const router = useRouter();
  const { match: m, sponsor, myStore } = sponsored;
  const creator = sponsor.creator;

  const open = () => {
    posthog?.capture('sponsored_recipe_opened', sponsorProps(sponsored));
    router.push({ pathname: '/quest/[id]', params: { id: m.quest.id } });
  };

  return (
    <View style={[styles.card, creator && styles.cardCreator]}>
      <Disclosure sponsor={sponsor} myStore={myStore} />
      {creator ? <CreatorRow creator={creator} brand={sponsor.brand} /> : null}
      <View style={styles.top}>
        <Text style={styles.title}>{m.quest.title}</Text>
        <View style={styles.chips}>
          <View style={styles.savesChip} accessibilityLabel={`Saves ${m.items.length} items`}>
            <Text style={styles.chipText}>SAVES {m.items.length}</Text>
          </View>
          <View style={styles.xpChip}>
            <Text style={styles.chipText}>+{QUEST_BONUS_XP} XP</Text>
          </View>
        </View>
      </View>
      {creator ? <Text style={styles.quote}>&ldquo;{creator.quote}&rdquo;</Text> : null}
      <Text style={styles.meta}>
        {m.quest.minutes} min{m.atRiskCount > 0 ? ` · ${m.atRiskCount} to use soon` : ''}
      </Text>
      <View style={styles.uses}>
        {m.items.map((item) => {
          const b = dayBadge(item);
          return (
            <View key={item.id} style={styles.use}>
              <PixelFoodArt category={item.category} name={item.name} size={28} />
              <Text style={styles.useName} numberOfLines={1}>
                {item.name}
              </Text>
              <View style={[styles.useBadge, { backgroundColor: b.bg }]}>
                <Text style={styles.useBadgeText}>{b.label}</Text>
              </View>
            </View>
          );
        })}
      </View>
      <ProductStrip sponsor={sponsor} />
      <PixelButton label="Cook this" small onPress={open} />
    </View>
  );
}

// Shown under the title on a sponsored recipe's page.
export function SponsorNote({ sponsor, myStore }: { sponsor: Sponsor; myStore?: boolean }) {
  return (
    <View style={[styles.note, sponsor.creator && styles.cardCreator]}>
      <Disclosure sponsor={sponsor} myStore={myStore} />
      {sponsor.creator ? <CreatorRow creator={sponsor.creator} brand={sponsor.brand} /> : null}
      <ProductStrip sponsor={sponsor} />
    </View>
  );
}

const styles = themedStyles(() => ({
  card: {
    gap: 8,
    marginHorizontal: 20,
    padding: 14,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.fridgeShadow,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  cardCreator: {
    shadowColor: colors.accentPink,
  },
  note: {
    gap: 8,
    padding: 12,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.fridgeShadow,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  badge: {
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRadius: 2,
    backgroundColor: AD_RED,
  },
  badgeText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: '#FFFFFF',
  },
  barSponsor: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
  },
  barFill: {
    flex: 1,
  },
  barMine: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.inkMuted,
  },
  creatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentPink,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  avatarText: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  creatorText: {
    flex: 1,
  },
  creatorName: {
    fontFamily: fonts.hand,
    fontSize: 18,
    color: colors.ink,
  },
  creatorHandle: {
    fontFamily: fonts.hand,
    fontSize: 15,
    color: colors.inkMuted,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: {
    flex: 1,
    fontFamily: fonts.pixel,
    fontSize: 10,
    lineHeight: 15,
    color: colors.ink,
  },
  chips: {
    alignItems: 'flex-end',
    gap: 4,
  },
  savesChip: {
    paddingHorizontal: 5,
    paddingVertical: 4,
    backgroundColor: colors.mint,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  xpChip: {
    paddingHorizontal: 5,
    paddingVertical: 4,
    backgroundColor: colors.yellow,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  chipText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  quote: {
    fontFamily: fonts.hand,
    fontSize: 18,
    lineHeight: 19,
    color: colors.ink,
  },
  meta: {
    fontFamily: fonts.hand,
    fontSize: 18,
    lineHeight: 19,
    color: colors.inkMuted,
  },
  uses: {
    flexDirection: 'row',
    gap: 6,
  },
  use: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 6,
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  useName: {
    fontFamily: fonts.hand,
    fontSize: 16,
    color: colors.ink,
    maxWidth: '92%',
  },
  useBadge: {
    paddingHorizontal: 3,
    paddingVertical: 2,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  useBadgeText: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.ink,
  },
  product: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    backgroundColor: colors.background,
    borderWidth: 2,
    borderColor: colors.ink,
    borderStyle: 'dashed',
  },
  productText: {
    flex: 1,
    gap: 2,
  },
  productLabel: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.inkMuted,
  },
  productName: {
    fontFamily: fonts.hand,
    fontSize: 18,
    color: colors.ink,
  },
  productPitch: {
    fontFamily: fonts.hand,
    fontSize: 15,
    lineHeight: 16,
    color: colors.inkMuted,
  },
}));
