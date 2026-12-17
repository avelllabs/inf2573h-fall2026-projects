import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { useAppSize } from '@/hooks/useAppSize';

const LIGHT = require('../../assets/paper/grain-light.png');
const DARK = require('../../assets/paper/grain-dark.png');
const TILE = 180; // the design's 180px noise tile, at 1pt per CSS px

// The Paper themes' paper grain (the design's feTurbulence noise, 7% ink on Paper, 6% on Paper Dark).
// Tiled by hand: iOS doesn't repeat a bundled image with resizeMode="repeat".
export function PaperGrain({ dark }: { dark: boolean }) {
  const { width, height } = useAppSize();
  const cols = Math.ceil(width / TILE);
  const rows = Math.ceil(height / TILE);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: rows * cols }, (_, i) => (
        <Image
          key={i}
          source={dark ? DARK : LIGHT}
          style={{ position: 'absolute', left: (i % cols) * TILE, top: Math.floor(i / cols) * TILE, width: TILE, height: TILE }}
        />
      ))}
    </View>
  );
}
