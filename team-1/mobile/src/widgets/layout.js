// The layout every FridgePal widget uses. Plain JavaScript on purpose.
//
// Expo's Babel preset turns a function marked 'widget' into a string of its own source, which is saved
// for the widget to run in a separate JavaScript runtime. So this function must be self-contained:
//   - it can only use the SwiftUI components and modifiers (HStack, Text, font, padding ...), which the
//     widget runtime provides as globals, and the props it is given;
//   - no hooks, no imports of our own code, no values from outside the function;
//   - no TypeScript syntax in the body, because that would end up in the stored text.
// Several widgets share this one layout and pick what to draw from props.kind.
import { Button, HStack, Image, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { background, clipShape, containerBackground, font, foregroundStyle, frame, lineLimit, buttonStyle, opacity, padding, resizable, shapes, widgetURL } from '@expo/ui/swift-ui/modifiers';

export const layout = (props, env) => {
  'widget';
  // The app theme's look (lib/widgetSkin.ts). Older saved entries may have none, so fall back to Pixel.
  const S = props.skin || {};
  const INK = S.ink || '#2B2B3A';
  const MUTED = S.muted || '#716F78';
  const PAPER = S.surface || '#FFFCF4';
  const LINE = S.line === undefined ? 1.5 : S.line;
  const LINE_COLOR = S.lineColor || INK;
  const R = S.radius === undefined ? 1 : S.radius;
  // A filled, rounded box with its outline drawn as a second rounded layer, so the outline follows the
  // corners (a plain border would stay square). `r` is the inner corner radius in points.
  const ring = (bg, r, w) => {
    const width = w === undefined ? LINE : w;
    const inner = [background(bg, shapes.roundedRectangle({ cornerRadius: r })), clipShape('roundedRectangle', r)];
    return width > 0 ? inner.concat([padding({ all: width }), background(LINE_COLOR, shapes.roundedRectangle({ cornerRadius: r + width }))]) : inner;
  };
  const TAG_R = S.tagRadius === undefined ? 2 : S.tagRadius;
  // Tags are one filled shape; only Pixel draws an outline round them.
  const TAG_LINE = S.tagLine === undefined ? LINE : S.tagLine;
  const mono = (size, weight) => font({ size, weight: weight || S.labelWeight || 'heavy', design: S.labelFont || 'monospaced' });
  const k = props.kind;

  // A small label like the day badge on a fridge item. `hot` marks what is due today.
  const tag = (text, bg, hot) => (
    <Text modifiers={[mono(7), foregroundStyle(hot ? S.hotText || INK : S.tagText || INK), padding({ horizontal: TAG_R > 6 ? 6 : 4, vertical: 3 }), ...ring(bg, TAG_R, TAG_LINE)]}>{text}</Text>
  );

  // A food picture. Pixel: card with an ink outline. Play: rounder sticker. Paper: the print on the page.
  const tile = (img, size, bg, faded) => {
    const pic = img ? <Image uiImage={img} modifiers={[resizable(), frame({ width: size * 0.8, height: size * 0.8 })]} /> : <Spacer />;
    if (S.tile === 'bare') {
      return <ZStack modifiers={[frame({ width: size, height: size }), opacity(faded ? 0.4 : 1)]}>{pic}</ZStack>;
    }
    const corner = S.tile === 'sticker' ? size / 3 : size / 4;
    const edge = S.tileLine === undefined ? 1.5 : S.tileLine;
    return (
      <VStack modifiers={[padding({ all: edge }), background(LINE_COLOR, shapes.roundedRectangle({ cornerRadius: corner + edge })), opacity(faded ? 0.45 : 1)]}>
        <ZStack modifiers={[frame({ width: size, height: size }), background(bg, shapes.roundedRectangle({ cornerRadius: corner }))]}>{pic}</ZStack>
      </VStack>
    );
  };

  const labelRow = (text, right) => (
    <HStack>
      <Text modifiers={[mono(8), foregroundStyle(INK)]}>{text}</Text>
      <Spacer />
      {right || <Spacer />}
    </HStack>
  );

  const plain = (text, size, weight, color) => (
    <Text modifiers={[font({ size, weight: weight || 'regular', design: S.bodyFont || 'monospaced' }), foregroundStyle(color || INK), lineLimit(1)]}>{text}</Text>
  );
  // Food and dish names: the theme's title face (serif in Paper, rounded in Play).
  const title = (text, size) => (
    <Text modifiers={[font({ size: size * (S.titleScale || 1), weight: S.titleWeight || 'bold', design: S.titleFont || 'monospaced' }), foregroundStyle(INK), lineLimit(1)]}>{text}</Text>
  );

  // The card. Its edge is the theme's frame colour (ink, electric blue, or the page itself in Paper).
  // Paper adds a rule under the heading. Tapping it opens the app at `url`.
  const shell = (url, children) => {
    const body = S.rule > 0
      ? [children[0], <Spacer key="rule" modifiers={[frame({ height: S.rule, maxWidth: 10000 }), background(INK)]} />].concat(children.slice(1))
      : children;
    return (
      <VStack modifiers={[containerBackground(S.frame || INK, 'widget'), widgetURL('fridgepal://' + url)]}>
        <VStack alignment="leading" spacing={4} modifiers={[padding({ all: 11 }), frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }), background(props.tint, shapes.roundedRectangle({ cornerRadius: S.cardRadius === undefined ? 21 : S.cardRadius }))]}>
          {body}
        </VStack>
      </VStack>
    );
  };

  const family = env.widgetFamily;
  if (family === 'accessoryCircular') {
    return (
      <VStack spacing={0}>
        <Text modifiers={[font({ size: 22, weight: 'bold' })]}>{String(props.count || 0)}</Text>
        <Text modifiers={[font({ size: 9, weight: 'semibold' })]}>DUE</Text>
      </VStack>
    );
  }
  if (family === 'accessoryInline') {
    return <Text>{props.name ? props.name + ' · ' + props.line : 'Fridge: nothing due'}</Text>;
  }
  if (family === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={1}>
        <Text modifiers={[font({ size: 10, weight: 'semibold' })]}>FRIDGEPAL</Text>
        <Text modifiers={[font({ size: 15, weight: 'bold' }), lineLimit(1)]}>{props.name ? props.name : 'Nothing due'}</Text>
        <Text modifiers={[font({ size: 12 }), lineLimit(1)]}>{props.count > 1 ? props.line + ' · +' + (props.count - 1) + ' more' : props.line}</Text>
      </VStack>
    );
  }

  if (k === 'use') {
    return shell('/', [
      <HStack key="l">{labelRow(props.calm ? 'ALL CALM' : 'USE TODAY', props.calm ? null : tag(String(props.count), S.hot || '#FF8D91', true))}</HStack>,
      <HStack key="t">{tile(props.img, 54, props.bg)}<Spacer /></HStack>,
      <Spacer key="s" minLength={2} />,
      <VStack key="n" alignment="leading" spacing={1}>
        {title(props.name, 15)}
        {plain(props.line, 11, 'regular', MUTED)}
      </VStack>,
    ]);
  }

  if (k === 'cook') {
    const parts = [];
    props.items.forEach((it, i) => {
      if (i > 0) parts.push(<Text key={'p' + i} modifiers={[mono(9), foregroundStyle(MUTED)]}>+</Text>);
      parts.push(<VStack key={'i' + i}>{tile(it.img, 38, it.bg, !it.have)}</VStack>);
    });
    if (props.dishImg) {
      parts.push(<Text key="gt" modifiers={[mono(9), foregroundStyle(MUTED)]}>{'>'}</Text>);
      parts.push(<VStack key="dish">{tile(props.dishImg, 38, S.dishBg || '#F2CBD5')}</VStack>);
    }
    return shell('/?tab=recipes', [
      <HStack key="l">{labelRow('COOK TONIGHT', props.tag ? tag(props.tag, props.tagBg, props.tagBg === S.hot) : null)}</HStack>,
      <VStack key="d">{title(props.dish, 17)}</VStack>,
      props.empty ? <VStack key="e">{plain(props.note, 12, 'regular', MUTED)}</VStack> : <HStack key="s" spacing={5}>{parts}</HStack>,
      props.empty ? <Spacer key="sp" /> : <VStack key="n">{plain(props.note, 12, 'regular', MUTED)}</VStack>,
    ]);
  }

  if (k === 'week') {
    return shell('/', [
      <HStack key="l">{labelRow('THIS WEEK', tag(props.total + ' EXPIRING', S.warm || '#FFE882'))}</HStack>,
      <HStack key="w" spacing={3}>
        {props.days.map((d, i) => (
          <VStack key={'d' + i} spacing={2} modifiers={[padding({ top: 4 }), frame({ maxWidth: 10000 }), ...ring(d.today ? (S.tile === 'bare' ? PAPER : S.warm || '#FFE882') : PAPER, 7 * R, d.today && S.tile === 'bare' ? LINE * 2 : LINE)]}>
            <Text modifiers={[mono(6), foregroundStyle(INK), lineLimit(1)]}>{d.label}</Text>
            <Text modifiers={[font({ size: 12, weight: 'semibold', design: 'monospaced' }), foregroundStyle(MUTED)]}>{String(d.date)}</Text>
            {d.imgs.map((img, j) => (img ? <Image key={'g' + j} uiImage={img} modifiers={[resizable(), frame({ width: 22, height: 22 })]} /> : <Spacer key={'g' + j} />))}
            {d.more > 0 ? <Text modifiers={[mono(6), foregroundStyle(MUTED)]}>{'+' + d.more}</Text> : <Spacer minLength={0} />}
            <Spacer minLength={0} />
            <Spacer modifiers={[frame({ height: 5, maxWidth: 10000 }), background(d.bar || 'transparent')]} />
          </VStack>
        ))}
      </HStack>,
    ]);
  }

  if (k === 'past') {
    return shell('/', [
      <HStack key="l">{labelRow('PAST THEIR DATE', props.empty ? null : tag(String(props.total), S.hot || '#FF8D91', true))}</HStack>,
      props.empty ? (
        <VStack key="e">{plain('Nothing is past its date.', 13, 'regular', MUTED)}</VStack>
      ) : (
        <VStack key="r" alignment="leading" spacing={5}>
          {props.rows.map((r, i) => (
            <HStack key={'r' + i} spacing={8}>
              {tile(r.img, 32, r.bg)}
              {title(r.name, 14)}
              <Spacer />
              {tag(r.label, S.hot || '#FF8D91', true)}
            </HStack>
          ))}
        </VStack>
      ),
    ]);
  }

  if (k === 'shop') {
    const column = (title, rows, bg, boxes) => (
      <VStack alignment="leading" spacing={7} modifiers={[padding({ all: 8 }), frame({ maxWidth: 10000, alignment: 'leading' }), ...ring(bg, 9 * R)]}>
        <Text modifiers={[mono(7), foregroundStyle(INK)]}>{title}</Text>
        {rows.length ? rows.map((r, i) => (
          <HStack key={title + i} spacing={5}>
            {boxes ? <Text modifiers={[mono(10), foregroundStyle(INK)]}>{'□'}</Text> : <Spacer modifiers={[frame({ width: 0 })]} />}
            {r.img ? <Image uiImage={r.img} modifiers={[resizable(), frame({ width: 24, height: 24 })]} /> : <Spacer modifiers={[frame({ width: 0 })]} />}
            <VStack alignment="leading" spacing={0}>
              {plain(r.name, 12, 'bold')}
              {plain(r.sub, 10, 'regular', MUTED)}
            </VStack>
          </HStack>
        )) : plain(boxes ? 'Nothing low' : 'Nothing yet', 11, 'regular', MUTED)}
      </VStack>
    );
    return shell('/', [
      <HStack key="l">{labelRow('BEFORE YOU SHOP', tag(props.tag, S.info || '#CDE7F7'))}</HStack>,
      <HStack key="c" spacing={8} alignment="top">
        {column('SKIP · YOU HAVE', props.skip, S.freshSurface || '#DCF2DE', false)}
        {column('GET · LOW OR NEEDED', props.get, PAPER, true)}
      </HStack>,
      <Spacer key="s" />,
    ]);
  }

  // The Shopping mode switch. A widget button can't flip an app setting, so it flips the widget's own
  // `on` value; the app reads that back the next time it opens (see lib/widgetSync.ios.ts).
  return shell('/', [
    <HStack key="l">{labelRow('SHOPPING MODE', null)}</HStack>,
    <HStack key="t">{tile(props.img, 54, S.info || '#CDE7F7')}<Spacer /></HStack>,
    <Spacer key="s" />,
    <Button
      key="b"
      label={props.on ? 'ON · ' + props.toGet + ' to get' : 'OFF'}
      target="toggle-shopping-mode"
      onPress={() => Object.assign({}, props, { on: !props.on, tint: S.tints ? (props.on ? S.tints.cream : S.tints.shopOn) : props.on ? '#FFF6E5' : '#E3F1FB' })}
      modifiers={[buttonStyle('plain'), mono(10), foregroundStyle(INK), padding({ horizontal: 8, vertical: 5 }), ...ring(props.on ? S.switchOn || '#9EE1A7' : PAPER, TAG_R)]}
    />,
  ]);
};
