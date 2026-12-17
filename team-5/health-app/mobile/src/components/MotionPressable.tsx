import React, { forwardRef, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, type PressableProps, type View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useAppleDesign } from '../lib/apple-design';
import { motion, useAppTheme } from '../theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Small, interruptible press feedback. The original Pressable owns taps and routing. */
export const MotionPressable = forwardRef<View, PressableProps>(function MotionPressable(
  { style, disabled, accessibilityState, onPressIn, onPressOut, onFocus, onBlur, onHoverIn, onHoverOut, ...props }, ref,
) {
  const { reducedMotion } = useAppleDesign();
  const { colors, motionEnabled } = useAppTheme();
  const scale = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);

  useEffect(() => { if (disabled) setPressed(false); }, [disabled]);

  useEffect(() => {
    cancelAnimation(scale);
    if (reducedMotion || disabled || !motionEnabled) scale.value=1;
    else scale.value=withTiming(pressed ? motion.pressScale : 1,{duration:motion.pressMs,easing:Easing.out(Easing.cubic)});
    return () => cancelAnimation(scale);
  }, [disabled, pressed, reducedMotion, motionEnabled, scale]);

  const resolvedStyle = StyleSheet.flatten(typeof style === 'function' ? style({ pressed: pressed && !disabled, hovered: hovered && !disabled }) : style);
  const animatedStyle=useAnimatedStyle(()=>({transform:[...(Array.isArray(resolvedStyle?.transform)?resolvedStyle.transform:[]),{scale:scale.value}]}));
  // react-native-web 0.21 consumes individual ARIA props, not the native state object.
  // Keep both representations so preview keyboard/screen-reader states match native controls.
  const webState = Platform.OS === 'web' ? {
    'aria-busy': accessibilityState?.busy,
    'aria-checked': accessibilityState?.checked,
    'aria-disabled': disabled ?? accessibilityState?.disabled,
    'aria-expanded': accessibilityState?.expanded,
    'aria-selected': accessibilityState?.selected,
  } : {};
  return <AnimatedPressable {...webState} {...props} ref={ref} disabled={disabled} accessibilityState={accessibilityState}
    onPressIn={event => { setPressed(true); onPressIn?.(event); }}
    onPressOut={event => { setPressed(false); onPressOut?.(event); }}
    onFocus={event => {
      // A pointer tap also focuses a web button. Only keyboard focus needs the ring.
      const target = event.target as unknown as { matches?: (selector: string) => boolean };
      setFocused(Platform.OS === 'web' && Boolean(target.matches?.(':focus-visible')));
      onFocus?.(event);
    }}
    onBlur={event => { setFocused(false); setPressed(false); onBlur?.(event); }}
    onHoverIn={event => { setHovered(true); onHoverIn?.(event); }}
    onHoverOut={event => { setHovered(false); onHoverOut?.(event); }}
    style={[resolvedStyle, {
      opacity: disabled ? (resolvedStyle?.opacity ?? 0.45) : pressed ? 0.94 : (resolvedStyle?.opacity ?? 1),
      ...(disabled&&Platform.OS==='web'?{backgroundImage:'none',boxShadow:'none'}:{}),
    }, animatedStyle, focused && Platform.OS === 'web' && { outlineColor: colors.accent, outlineStyle: 'solid', outlineWidth: 2, outlineOffset: 3 }]} />;
});
