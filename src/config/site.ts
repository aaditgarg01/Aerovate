export const site = {
  name: 'Aerovate',
  tagline: 'Ideas take flight.',
  // Official VIT Stellar contact/channels, verified from the reference site.
  // Replace here when dedicated Aerovate channels are provided.
  contact: { label: 'VIT Stellar', email: 'astronomy@vit.ac.in' },
  socials: [
    { label: 'Instagram', url: 'https://www.instagram.com/vit_stellar/' },
    { label: 'LinkedIn', url: 'https://www.linkedin.com/company/vit-stellar/' },
    { label: 'GitHub', url: 'https://github.com/AstronomyClub-VITStellar' },
  ],
  // Profile destinations live here so they can be updated independently of the footer.
  developers: [
    { name: 'Aadit Garg', profiles: [
      { label: 'GitHub', url: 'https://github.com/aaditgarg01' },
      { label: 'LinkedIn', url: 'https://www.linkedin.com/in/aadit-garg22/' },
    ] },
    { name: 'Darsh L', profiles: [
      { label: 'GitHub', url: 'https://github.com/Dracula27581234' },
      { label: 'LinkedIn', url: 'https://www.linkedin.com/in/darsh-lakshmikanth-b83326388/' },
    ] },
    { name: 'Harsh Choudhary', profiles: [
      { label: 'GitHub', url: 'https://github.com/SpyApple-web' },
      { label: 'LinkedIn', url: 'https://www.linkedin.com/in/harsh-choudhary-4b4300424/' },
    ] },
    { name: 'Rishit Aggarwal', profiles: [
      { label: 'GitHub', url: 'https://github.com/aggarwalrishit9' },
      { label: 'LinkedIn', url: 'https://www.linkedin.com/in/rishit-aggarwal-88504b419/' },
    ] },
    { name: 'Sushant Singh', profiles: [
      { label: 'GitHub', url: 'https://github.com/singhsushant4684-eng' },
      { label: 'LinkedIn', url: 'https://www.linkedin.com/in/sushant-singh-663301378/' },
    ] },
    { name: 'Ayush Bhuyan', profiles: [
      { label: 'GitHub', url: 'https://github.com/ayushbhuyan2008' },
      { label: 'LinkedIn', url: 'https://www.linkedin.com/in/ayush-animesh-bhuyan-b732b4377' },
    ] },
    { name: 'Krishna VP', profiles: [
      { label: 'GitHub', url: 'https://github.com/VPK570' },
      { label: 'LinkedIn', url: 'https://www.linkedin.com/in/vp-krishna' },
    ] },
  ],
} as const;

export const navigation = [
  { label: 'Home', to: '/' },
  { label: 'Thrust Tech', to: '/#thrust-tech' },
  { label: 'Team formation', to: '/#team-formation' },
  { label: 'Certificates', to: '/#certificates' },
  { label: 'The event', to: '/#event' },
  { label: 'Rocket', to: '/#rocket-model' },
  { label: 'Past POCs', to: '/#pocs' },
  { label: 'Glimpses', to: '/#glimpses' },
] as const;

export const sections = { home: 'home', thrust: 'thrust-tech', teamFormation: 'team-formation', certificates: 'certificates', event: 'event', rocketModel: 'rocket-model', pocs: 'pocs', glimpses: 'glimpses', contact: 'contact' } as const;
