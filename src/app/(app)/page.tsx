type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

// What /auth/callback has to say after a guest comes back from Google.
function getNotice(params: Awaited<SearchParams>): string | null {
    if (params.account === 'created') {
        return 'Your account is ready. Your boards are saved to it, and the guest limits are gone.';
    }
    if (params.account === 'failed') {
        return "Your account wasn't created. Nothing was changed, so you can try again whenever you like.";
    }
    const moved = Number(params.moved);
    if (Number.isInteger(moved) && moved > 0) {
        return moved === 1
            ? 'Your guest board is in this account now.'
            : `Your ${moved} guest boards are in this account now.`;
    }
    return null;
}

export default async function HomePage({ searchParams }: { searchParams: SearchParams }) {
    const notice = getNotice(await searchParams);
    return (
        <div className="p-4">
            {notice && <p role="status" className="mb-4 rounded-lg border bg-muted px-4 py-3 text-sm">{notice}</p>}
            <p>Select a board, or create a new one.</p>
        </div>
    );
}
