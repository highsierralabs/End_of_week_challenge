/** USNO geocentric phase tables; UT values are the published provisional predictions. */
export const almanac = {
  venus2012: {
    url: 'https://aa.usno.navy.mil/downloads/transits/VenusTransit2012.pdf',
    offset: 554.4,
    ingressAngle: 40.7,
    phases: [
      '2012-06-05T22:09:40.6Z',
      '2012-06-05T22:27:28.7Z',
      '2012-06-06T01:29:35.9Z',
      '2012-06-06T04:31:42.8Z',
      '2012-06-06T04:49:30.9Z',
    ],
  },
  mercury2019: {
    url: 'https://aa.usno.navy.mil/downloads/transits/Mercury2019_info.pdf',
    offset: 75.9,
    ingressAngle: 109.8,
    phases: [
      '2019-11-11T12:35:27.2Z',
      '2019-11-11T12:37:08.5Z',
      '2019-11-11T15:19:48.3Z',
      '2019-11-11T18:02:33.3Z',
      '2019-11-11T18:04:14.7Z',
    ],
  },
} as const;
