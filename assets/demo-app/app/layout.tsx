export const metadata = { title: 'Acme Notes', description: 'Notes that organise themselves for busy teams.', openGraph: { images: ['/og.png'] } };
export default function RootLayout({ children }: any) { return <html><body>{children}<footer><a href="/privacy">Privacy</a></footer></body></html>; }
