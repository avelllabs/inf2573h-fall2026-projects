import React, { Children, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { useAppSize } from '@/hooks/useAppSize';
import { useReducedMotion } from 'react-native-reanimated';
import { themedStyles } from '@/theme/theme';

// Native paging keeps both screens mounted and moves them together with the finger.
export function HomePager({ page, onPageChange, scrollEnabled, children }: {
  page: 0 | 1;
  onPageChange: (page: 0 | 1) => void;
  scrollEnabled: boolean;
  children: [React.ReactNode, React.ReactNode];
}) {
  const pager = useRef<ScrollView>(null);
  const { width: windowWidth } = useAppSize();
  const [width, setWidth] = useState(windowWidth);
  // Each page gets the pager's height too. Without it a tall page (the recipes list) stretches to fit
  // its content on the web, so its own ScrollView never has anything to scroll.
  const [height, setHeight] = useState<number | undefined>(undefined);
  const [initialOffset] = useState(() => ({ x: windowWidth * page, y: 0 }));
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    pager.current?.scrollTo({ x: page * width, animated: !reducedMotion });
  }, [page, width, reducedMotion]);

  return (
    <ScrollView
      ref={pager}
      horizontal
      pagingEnabled
      directionalLockEnabled
      nestedScrollEnabled
      bounces={false}
      showsHorizontalScrollIndicator={false}
      scrollEnabled={scrollEnabled}
      contentInsetAdjustmentBehavior="never"
      contentOffset={initialOffset}
      style={styles.pager}
      onLayout={({ nativeEvent }) => {
        const nextWidth = nativeEvent.layout.width;
        if (nativeEvent.layout.height !== height) setHeight(nativeEvent.layout.height);
        if (nextWidth !== width) {
          setWidth(nextWidth);
          pager.current?.scrollTo({ x: page * nextWidth, animated: false });
        }
      }}
      onMomentumScrollEnd={({ nativeEvent }) => {
        onPageChange(nativeEvent.contentOffset.x >= width / 2 ? 1 : 0);
      }}
    >
      {Children.map(children, (child, index) => (
        <View style={{ width, height }} accessibilityElementsHidden={page !== index}
          importantForAccessibility={page === index ? 'auto' : 'no-hide-descendants'}>
          {child}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = themedStyles(() => ({
  pager: { flex: 1 },
}));
