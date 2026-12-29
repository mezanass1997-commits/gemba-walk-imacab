/** Nom de l'application (celui du logo). « GEMBA WALK » reste le nom de l'espace du même nom. */
export const APP_NAME = 'IMACAB Service 5S & Méthodes';
export const LOGO = './logo-5s-methodes.png';
/** APK Android publié avec le site ; version.json donne son numéro */
export const APK = './apk/IMACAB-5S-Methodes.apk';
/** Application Android installée sur ce téléphone (null dans un navigateur) */
export const androidApp = () => (window as any).GembaAndroid as { version(): number; versionName?(): string; openMigration?(): void } | undefined;
