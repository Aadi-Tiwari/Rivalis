import big from './data/films.json'

/** The film that suits this screen: up to 4K where the pixels exist, 1920 wide everywhere else.
 *  While a phone lays out the page, its window can claim to be wider than its screen. */
export const film = (name: string) => ((big as string[]).includes(name) && Math.min(innerWidth, screen.width) * devicePixelRatio > 2000 ? `/films/big/${name}.mp4` : `/films/${name}.mp4`)
