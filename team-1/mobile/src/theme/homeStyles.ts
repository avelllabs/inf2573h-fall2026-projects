// The home screen in Paper / Paper Dark (.t-neo) and Play Mode (.t-pl), with every value taken from
// the FridgePal Theme Options design. Applied on top of the Pixel styles in app/index.tsx and
// components/ItemTile.tsx. Pixel Art is the app's original design and has no entry here.
import { em, exactStyles, PRINT, PRINT_FONTS as F } from './print';

export const PLAY = {
  blue: '#2B59FF',
  coral: '#FF6B57',
  orange: '#FF9F1C',
  pink: '#FF7AC6',
  yellow: '#FFD23F',
  purple: '#8B5CF6',
  ink: '#1A1446',
  base: '#FFF7E8',
  white: '#FFFFFF',
  shadow: 'rgba(26,20,70,0.85)',
  emptyRing: 'rgba(26,20,70,0.22)',
  chips: { dairy: '#C2D3FF', produce: '#B9F0C9', meat: '#FFC4E3' } as Record<string, string>,
};

export const PLAY_FONTS = {
  display: 'BricolageGrotesque_800ExtraBold',
  bold: 'Nunito_700Bold',
  extraBold: 'Nunito_800ExtraBold',
  black: 'Nunito_900Black',
};

const hardShadow = (y: number) => ({ shadowColor: PLAY.ink, shadowOffset: { width: 0, height: y }, shadowOpacity: 1, shadowRadius: 0, elevation: 0 });

export const paperHome = exactStyles(() => {
  const P = PRINT;
  return {
    header: { marginHorizontal: 18, paddingHorizontal: 0, paddingTop: 6, paddingBottom: 10, minHeight: 52, borderBottomWidth: 2, borderBottomColor: P.rule },
    streak: { height: 30, paddingHorizontal: 9, gap: 5, backgroundColor: 'transparent', borderWidth: 1.5, borderColor: P.rule },
    streakText: { fontFamily: F.bold, fontSize: 12, color: P.ink, fontVariant: ['tabular-nums'] },
    // A plain page-coloured circle so the red (Paper) or blue (Paper Dark) Sprout inside stands out.
    avatar: { width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, borderColor: P.rule, backgroundColor: P.paper },
    levelTag: { right: -7, bottom: -4, paddingHorizontal: 3, paddingVertical: 2, backgroundColor: P.ink },
    levelTagText: { fontFamily: F.bold, fontSize: 7.5, letterSpacing: em(0.1, 7.5), color: P.paper },

    tabs: { marginHorizontal: 18, marginTop: 0, padding: 0, gap: 0, backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0, borderBottomWidth: 1, borderBottomColor: P.rule },
    tab: { minHeight: 54, gap: 5, paddingVertical: 0, borderRadius: 0, borderWidth: 0, backgroundColor: 'transparent' },
    tabDivider: { borderLeftWidth: 1, borderLeftColor: P.hair },
    tabUnderline: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 4, backgroundColor: P.accent },
    tabText: { fontFamily: F.semibold, fontSize: 11, letterSpacing: em(0.12, 11), color: P.ink3 },
    tabTextOn: { color: P.ink },
    tabBadgeAlert: { paddingHorizontal: 6, paddingVertical: 3, borderWidth: 0, backgroundColor: P.ink },
    tabBadgeCount: { paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1, borderColor: P.rule, backgroundColor: 'transparent' },
    tabBadgeText: { fontFamily: F.bold, fontSize: 8.5, letterSpacing: em(0.1, 8.5), color: P.paper },
    tabBadgeCountText: { color: P.ink },

    panel: { paddingTop: 12, gap: 12 },
    chips: { gap: 6, paddingHorizontal: 18 },
    chip: { minHeight: 30, height: 30, paddingHorizontal: 11, borderWidth: 1, borderColor: P.rule, borderRadius: 0, backgroundColor: 'transparent' },
    chipOn: { backgroundColor: P.ink },
    chipText: { fontFamily: F.medium, fontSize: 12.5, color: P.ink },
    chipTextOn: { color: P.paper },
    chipCount: { fontFamily: F.semibold, fontSize: 10.5, color: P.ink3, opacity: 1 },
    chipCountOn: { color: P.paper, opacity: 0.6 },

    fridge: {
      marginHorizontal: 18, padding: 0, backgroundColor: 'transparent', borderTopWidth: 2, borderColor: P.rule,
      borderTopLeftRadius: 0, borderTopRightRadius: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0,
    },
    fridgeSurface: { backgroundColor: 'transparent', borderTopLeftRadius: 0, borderTopRightRadius: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
    fridgeHeader: { height: undefined, paddingVertical: 6, paddingLeft: 0, paddingRight: 0, backgroundColor: 'transparent', borderBottomWidth: 1, borderBottomColor: P.hair },
    fridgeHeaderText: { fontFamily: F.serif, fontSize: 24, lineHeight: 28, letterSpacing: 0, color: P.ink },
    sortButton: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 0, borderWidth: 0, backgroundColor: 'transparent' },
    sortText: { fontFamily: F.semibold, fontSize: 10.5, letterSpacing: em(0.12, 10.5), color: P.ink2 },
    fridgeInner: { backgroundColor: 'transparent' },
    fridgeInnerContent: { paddingHorizontal: 0, paddingBottom: 0 },
    shelfLabel: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 8, paddingBottom: 6, paddingHorizontal: 0, borderBottomWidth: 1, borderBottomColor: P.hair },
    shelfLabelText: { fontFamily: F.bold, fontSize: 9, letterSpacing: em(0.16, 9), color: P.ink3 },
    shelfLabelUrgent: { color: P.accent },
    shelf: { justifyContent: 'flex-start', alignItems: 'stretch', paddingTop: 0, paddingBottom: 0, borderBottomWidth: 1, borderBottomColor: P.hair },
    cell: { flex: 1 },
    cellDivider: { borderLeftWidth: 1, borderLeftColor: P.hair },
    foot: { height: 6, paddingTop: 0 },
    footLine: { height: 1, backgroundColor: P.rule },
    footGap: { height: 1 },

    bottomBar: { paddingHorizontal: 18, paddingTop: 10, borderTopWidth: 0, backgroundColor: 'transparent' },
    cta: { flex: 1, height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: P.ink },
    ctaPlus: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: P.accent },
    ctaText: { fontFamily: F.semibold, fontSize: 13, letterSpacing: em(0.14, 13), color: P.paper },

    // Item tile (.ph-tile)
    tile: { width: '100%', paddingTop: 8, paddingHorizontal: 4, paddingBottom: 9, gap: 2 },
    tileDot: { top: 8, right: 8, width: 6, height: 6, borderWidth: 0, backgroundColor: P.hair },
    tileDotHot: { backgroundColor: P.accent },
    tileName: { fontFamily: F.semibold, fontSize: 12, letterSpacing: -0.12, color: P.ink, marginTop: 0, maxWidth: '100%' },
    tileCaption: { fontFamily: F.bold, fontSize: 8.5, letterSpacing: em(0.14, 8.5), color: P.ink3 },
    tileCaptionHot: { color: P.accent },
    emptySlot: { width: '100%', height: 0 },
  };
});

export const playHome = exactStyles(() => {
  const Y = PLAY;
  const PF = PLAY_FONTS;
  return {
    header: { paddingHorizontal: 18, paddingTop: 6, minHeight: 52 },
    titleRow: { gap: 7 },
    title: { fontFamily: PF.display, fontSize: 21, lineHeight: 26, letterSpacing: em(-0.035, 21), color: Y.ink },
    chev: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: Y.yellow, borderWidth: 2, borderColor: Y.ink },
    streak: { width: 52, height: 52, paddingHorizontal: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent', borderWidth: 0 },
    streakText: { fontFamily: PF.display, fontSize: 19, color: Y.ink },
    avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: Y.yellow, borderWidth: 2.5, borderColor: Y.ink, ...hardShadow(3) },
    levelTag: { right: -12, bottom: -7, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 99, backgroundColor: Y.pink, borderWidth: 2, borderColor: Y.ink, transform: [{ rotate: '-8deg' }] },
    levelTagText: { fontFamily: PF.black, fontSize: 9.5, lineHeight: 10, color: Y.ink },

    tabs: { marginHorizontal: 18, marginTop: 12, padding: 0, gap: 10, backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0 },
    tab: { minHeight: 54, gap: 5, paddingVertical: 0, borderRadius: 16, backgroundColor: Y.white, borderWidth: 2.5, borderColor: Y.ink, ...hardShadow(4) },
    tabOn: { backgroundColor: Y.yellow },
    tabText: { fontFamily: PF.black, fontSize: 13.5, color: Y.ink, letterSpacing: 0 },
    tabBadge: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 99, borderWidth: 0, backgroundColor: Y.coral },
    tabBadgeCount: { backgroundColor: Y.purple },
    tabBadgeText: { fontFamily: PF.black, fontSize: 10, lineHeight: 10, color: Y.white },

    panel: { paddingTop: 14, gap: 12 },
    chips: { gap: 7, paddingHorizontal: 18 },
    chip: { minHeight: 34, height: 34, paddingHorizontal: 12, borderRadius: 99, borderWidth: 2.5, borderColor: Y.ink },
    chipOn: { backgroundColor: Y.ink },
    chipText: { fontFamily: PF.extraBold, fontSize: 13, color: Y.ink },
    chipTextOn: { color: Y.white },
    chipCount: { fontFamily: PF.black, opacity: 0.6 },

    fridge: {
      marginHorizontal: 18, padding: 0, backgroundColor: Y.blue, borderWidth: 2.5, borderColor: Y.ink, overflow: 'visible',
      borderTopLeftRadius: 30, borderTopRightRadius: 30, borderBottomRightRadius: 22, borderBottomLeftRadius: 40, ...hardShadow(6),
    },
    fridgeSurface: { backgroundColor: 'transparent', borderTopLeftRadius: 28, borderTopRightRadius: 28, borderBottomRightRadius: 20, borderBottomLeftRadius: 38 },
    fridgeHeader: { height: undefined, paddingTop: 9, paddingBottom: 9, paddingLeft: 16, paddingRight: 14, backgroundColor: 'transparent', borderBottomWidth: 0 },
    fridgeHeaderText: { fontFamily: PF.display, fontSize: 20, letterSpacing: em(-0.03, 20), color: Y.white },
    sortButton: {
      minHeight: 0, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99,
      backgroundColor: Y.yellow, borderWidth: 2, borderColor: Y.ink, transform: [{ rotate: '3deg' }],
    },
    sortText: { fontFamily: PF.black, fontSize: 11, color: Y.ink, letterSpacing: 0 },
    fridgeInner: {
      marginHorizontal: 8, backgroundColor: Y.base, borderWidth: 2.5, borderBottomWidth: 0, borderColor: Y.ink,
      borderTopLeftRadius: 20, borderTopRightRadius: 20, borderBottomLeftRadius: 12, borderBottomRightRadius: 12,
    },
    fridgeInnerContent: { paddingTop: 8, paddingHorizontal: 8, paddingBottom: 0 },
    shelfLabel: { paddingTop: 0, paddingBottom: 6, paddingHorizontal: 2 },
    shelfLabelLater: { paddingTop: 2 },
    shelfLabelText: { fontFamily: PF.display, fontSize: 13, letterSpacing: em(-0.02, 13), color: Y.ink, opacity: 0.6 },
    shelfLabelUrgent: { color: Y.coral, opacity: 1 },
    shelf: { justifyContent: 'flex-start', alignItems: 'stretch', gap: 7, paddingTop: 0, paddingBottom: 8, marginBottom: 8, borderBottomWidth: 5, borderBottomColor: Y.yellow },
    cell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    foot: { height: 20, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 26, backgroundColor: 'transparent' },
    footBlock: { width: 30, height: 9, backgroundColor: Y.ink, borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },

    bottomBar: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 10, borderTopWidth: 0, backgroundColor: 'transparent' },
    cta: {
      flex: 1, height: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 22,
      backgroundColor: Y.coral, borderWidth: 2.5, borderColor: Y.ink, ...hardShadow(6),
    },
    ctaPressed: { transform: [{ translateY: 5 }], shadowOffset: { width: 0, height: 1 } },
    ctaPlus: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: Y.white },
    ctaPlusText: { fontFamily: PF.display, fontSize: 22, lineHeight: 26, color: Y.coral },
    ctaText: { fontFamily: PF.display, fontSize: 20, letterSpacing: em(-0.01, 20), color: Y.white },

    // Item tile (.ph-tile)
    tile: { width: '100%', paddingTop: 8, paddingHorizontal: 2, paddingBottom: 6, gap: 3 },
    tileName: { fontFamily: PF.display, fontSize: 13, lineHeight: 14.3, letterSpacing: em(-0.02, 13), color: Y.ink, marginTop: 0, maxWidth: '100%' },
    tileSticker: {
      position: 'absolute', top: 2, right: 0, zIndex: 2, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 99, borderWidth: 0,
      backgroundColor: Y.ink, transform: [{ rotate: '8deg' }], shadowOpacity: 0, elevation: 0,
    },
    tileStickerHot: { backgroundColor: Y.coral, borderWidth: 2, borderColor: Y.ink, paddingHorizontal: 5, paddingVertical: 3 },
    tileStickerOverdue: { backgroundColor: Y.purple },
    tileStickerText: { fontFamily: PF.black, fontSize: 8.5, lineHeight: 8.5, letterSpacing: em(0.04, 8.5), color: Y.white },
    tileDate: { fontFamily: PF.bold, fontSize: 11, color: Y.ink, opacity: 0.6 },
    emptySlot: { width: 46, height: 46, borderRadius: 23, borderWidth: 2.5, borderStyle: 'dashed', borderColor: Y.emptyRing, alignSelf: 'center' },
  };
});
