import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Ellipse, G, Path } from 'react-native-svg';
import { exerciseCatalog, type Exercise } from '../../../shared/exercises';
import { muscleMapPalette, muscleRegions, muscleRole, muscleRoleLabels, type BodyView } from '../lib/exerciseMuscleRegions';
import { useThemeStyles, type AppColors } from '../theme';

const bodyOutline = 'M60 40 L53 40 L51 48 L40 51 C30 52 25 59 24 71 L22 92 L20 108 L16 129 L12 147 L11 154 L13 161 L17 161 L21 152 L25 139 L30 121 L33 109 L38 90 L40 105 L39 119 L35 136 C30 151 30 167 31 184 L35 213 L33 230 L34 248 L35 265 L31 272 Q30 276 35 277 L43 276 L47 271 L47 254 L49 236 L49 218 L54 193 L57 166 L60 157 L63 166 L66 193 L71 218 L71 236 L73 254 L73 271 L77 276 L85 277 Q90 276 89 272 L85 265 L86 248 L87 230 L85 213 L89 184 C90 167 90 151 85 136 L81 119 L80 105 L82 90 L87 109 L90 121 L95 139 L99 152 L103 161 L107 161 L109 154 L108 147 L104 129 L100 108 L98 92 L96 71 C95 59 90 52 80 51 L69 48 L67 40 Z';
const mirrorTransform = 'translate(120 0) scale(-1 1)';

function BodyFigure({ side, exercise }: { side: BodyView; exercise: Exercise }) {
  const regions = muscleRegions.filter(region => region.view === side);
  return <Svg width="100%" height="100%" viewBox="0 0 120 286" focusable={false}>
    <Ellipse cx={60} cy={279} rx={25} ry={3} fill="#DDE4E6" opacity={0.6} />
    <G fill="#F2F4F4" stroke={muscleMapPalette.outline} strokeWidth={0.9} strokeLinejoin="round">
      <Path d={bodyOutline} />
      <Ellipse cx={60} cy={25} rx={12} ry={15} />
    </G>
    {regions.map(region => {
      const role = muscleRole(region.muscleId, exercise.primaryMuscleIds, exercise.secondaryMuscleIds);
      return <G key={region.muscleId} fill={muscleMapPalette[role]} stroke="#F8FAFA" strokeWidth={0.65} strokeLinejoin="round">
        {region.paths.map((path, index) => <React.Fragment key={index}>
          <Path d={path} />
          {region.mirror && <Path d={path} transform={mirrorTransform} />}
        </React.Fragment>)}
      </G>;
    })}
    <G fill="none" stroke={muscleMapPalette.outline} strokeWidth={0.8} strokeLinecap="round">
      <Path d="M38 215 Q42 217 46 215 M74 215 Q78 217 82 215" />
      {side === 'front' ? <Path d="M53 45 Q60 48 67 45 M58 145 L60 147 L62 145" />
        : <Path d="M60 46 L60 134 M60 143 L60 161" />}
    </G>
  </Svg>;
}

export function ExerciseMuscleMap({ exercise, zh }: { exercise: Exercise; zh: boolean }) {
 const ui = useThemeStyles(createUiStyles);

  const labels = muscleRoleLabels(exercise.trainingMode, zh);
  const names = (ids: string[]) => ids.map(id => {
    const muscle = exerciseCatalog.muscles.find(item => item.id === id);
    return muscle ? (zh ? muscle.nameZh : muscle.nameEn) : id.replaceAll('_', ' ');
  }).join(zh ? '、' : ' · ');
  const supporting = exercise.secondaryMuscleIds.filter(id => !exercise.primaryMuscleIds.includes(id));

  return <View style={ui.container}>
    <View style={ui.figures} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {(['front', 'back'] as const).map(side => <View key={side} style={ui.figureColumn}>
        <View style={ui.figure}><BodyFigure side={side} exercise={exercise} /></View>
        <Text style={ui.side}>{side === 'front' ? (zh ? '正面' : 'Front') : (zh ? '背面' : 'Back')}</Text>
      </View>)}
    </View>
    <View style={ui.legend}>
      {exercise.primaryMuscleIds.length > 0 && <View style={ui.legendGroup}>
        <View style={ui.legendHeading}>
          <View style={[ui.swatch, { backgroundColor: muscleMapPalette.primary }]} />
          <Text style={ui.label}>{labels.primary}</Text>
        </View>
        <Text style={ui.names}>{names(exercise.primaryMuscleIds)}</Text>
      </View>}
      {supporting.length > 0 && <View style={ui.legendGroup}>
        <View style={ui.legendHeading}>
          <View style={[ui.swatch, { backgroundColor: muscleMapPalette.supporting }]} />
          <Text style={ui.label}>{labels.supporting}</Text>
        </View>
        <Text style={ui.names}>{names(supporting)}</Text>
      </View>}
    </View>
    <Text style={ui.note}>{zh ? '肌群位置示意；颜色表示参与角色，不代表发力程度。' : 'Approximate regions. Colors show roles, not activation levels.'}</Text>
  </View>;
}

const createUiStyles = (colors: AppColors) => StyleSheet.create({
  container: { gap: 13 },
  figures: { flexDirection: 'row', justifyContent: 'center', gap: 16, paddingTop: 10, paddingHorizontal: 8, paddingBottom: 10, backgroundColor: colors.surfaceContainer, borderRadius: 20 },
  figureColumn: { flex: 1, maxWidth: 128, alignItems: 'center', gap: 5 },
  figure: { width: '100%', aspectRatio: 120 / 286 },
  side: { fontSize: 11, fontWeight: '600', letterSpacing: 0.5, color: colors.muted },
  legend: { gap: 11 },
  legendGroup: { gap: 4 },
  legendHeading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  swatch: { width: 9, height: 9, borderRadius: 3 },
  label: { fontSize: 12, fontWeight: '700', color: colors.ink },
  names: { fontSize: 13, lineHeight: 20, color: colors.muted },
  note: { fontSize: 11, lineHeight: 16, color: colors.muted },
});
