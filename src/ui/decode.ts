/** decodeURIComponent for text from the address bar: a damaged one ("#%", "/%E0") comes back as it is, not as an error. */
export function decodeAddress(text: string): string {
    try {
        return decodeURIComponent(text);
    } catch {
        return text;
    }
}
