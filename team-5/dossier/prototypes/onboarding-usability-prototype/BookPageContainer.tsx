import React from 'react';
import { motion, AnimatePresence } from 'motion/react';

interface BookPageContainerProps {
  pageKey: number | string;
  direction: number; // 1 for forward, -1 for backward
  children: React.ReactNode;
  animationStyle?: 'book' | 'slide';
}

export const BookPageContainer: React.FC<BookPageContainerProps> = ({
  pageKey,
  direction,
  children,
  animationStyle = 'book',
}) => {
  // 3D Book Page Turning Variants
  const bookVariants = {
    enter: (dir: number) => ({
      rotateY: dir > 0 ? 35 : -35,
      opacity: 0,
      scale: 0.96,
      x: dir > 0 ? 40 : -40,
      transformOrigin: dir > 0 ? 'left center' : 'right center',
    }),
    center: {
      rotateY: 0,
      opacity: 1,
      scale: 1,
      x: 0,
      transition: {
        duration: 0.35,
        ease: [0.16, 1, 0.3, 1] as const, // snappy settling curve
      },
    },
    exit: (dir: number) => ({
      rotateY: dir > 0 ? -35 : 35,
      opacity: 0,
      scale: 0.96,
      x: dir > 0 ? -40 : 40,
      transformOrigin: dir > 0 ? 'left center' : 'right center',
      transition: {
        duration: 0.25,
        ease: [0.4, 0, 0.2, 1] as const,
      },
    }),
  };

  const slideVariants = {
    enter: (dir: number) => ({
      x: dir > 0 ? 60 : -60,
      opacity: 0,
    }),
    center: {
      x: 0,
      opacity: 1,
      transition: {
        duration: 0.28,
        ease: [0.16, 1, 0.3, 1] as const,
      },
    },
    exit: (dir: number) => ({
      x: dir > 0 ? -60 : 60,
      opacity: 0,
      transition: {
        duration: 0.2,
      },
    }),
  };

  return (
    <div className="relative w-full [perspective:1400px] overflow-hidden flex-1 flex flex-col">
      <AnimatePresence mode="wait" custom={direction}>
        <motion.div
          key={pageKey}
          custom={direction}
          variants={animationStyle === 'book' ? bookVariants : slideVariants}
          initial="enter"
          animate="center"
          exit="exit"
          className="w-full flex-1 flex flex-col transform-gpu will-change-transform"
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
