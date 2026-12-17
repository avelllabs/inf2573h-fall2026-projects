/** Profile photos for people in the sample workspace and the Discover network, keyed by name.
 *  Roughly 70% have a photo; the rest fall back to initials, like a real contact list. */
export const PHOTOS: Record<string, string> = {
  'Sam Kim': '/avatars/p1.jpg',
  'Jordan Lee': '/avatars/p2.jpg',
  'Maya Patel': '/avatars/p4.jpg',
  'Leo Martins': '/avatars/p5.jpg',
  'Nina Okafor': '/avatars/p6.jpg',
  'Omar Haddad': '/avatars/p7.jpg',
  'Priya Shah': '/avatars/p8.jpg',
  'Dev P.': '/avatars/p9.jpg',
  'Priya N.': '/avatars/p10.jpg',
  'Tom W.': '/avatars/p11.jpg',
  'Lena K.': '/avatars/p12.jpg',
  'Marcus T.': '/avatars/p3.jpg',
  'Aisha R.': '/avatars/p14.jpg',
};
export const photoFor = (name: string) => PHOTOS[name] || null;
