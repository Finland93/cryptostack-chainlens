/* CryptoStack ChainLens - scanner widget. The bundled engine returns plain data; this file only draws it.
   Every text goes through textContent, so token names can not inject markup. Several scanners per page are fine. */
( function () {
'use strict';
const CFG = window.CSC_SCAN || { i18n: {} };
const t = ( k, f ) => ( CFG.i18n && CFG.i18n[ k ] ) || f;
const RING = { safe: '#16c784', warn: '#f5b23d', risk: '#f97b3d', danger: '#ef4d4d', scam: '#e11d48', unknown: '#8a91a6' };
const MOD = { safe: 'good', warn: 'warn', risk: 'risk', danger: 'danger', scam: 'scam', unknown: 'warn' };
const ICON = { critical: [ 'fail', '✕' ], fail: [ 'fail', '✕' ], warn: [ 'warn', '!' ], pass: [ 'pass', '✓' ], unknown: [ 'unknown', '?' ], info: [ 'unknown', 'i' ] };
let engine = null;
const loadEngine = () => ( engine = engine || import( new URL( CFG.engine, window.location.href ).href ).catch( ( e ) => { engine = null; throw e; } ) );

function el( tag, cls, ...kids ) {
	const n = document.createElement( tag );
	if ( cls ) { n.className = cls; }
	n.append( ...kids.filter( ( k ) => k !== null && k !== undefined ).map( ( k ) => ( k instanceof Node ? k : String( k ) ) ) );
	return n;
}
function link( href, text, cls ) {
	const a = el( 'a', cls, text );
	a.href = href; a.target = '_blank'; a.rel = 'noopener nofollow';
	return a;
}
const usd = ( n ) => {
	if ( n === null || n === undefined ) { return null; }
	for ( const [ v, s ] of [ [ 1e9, 'B' ], [ 1e6, 'M' ], [ 1e3, 'K' ] ] ) { if ( n >= v ) { return '$' + ( n / v ).toFixed( v === 1e3 ? 1 : 2 ) + s; } }
	return '$' + Math.round( n );
};
const price = ( n ) => ( ! n ? null : n >= 1 ? '$' + n.toLocaleString( undefined, { maximumFractionDigits: 2 } ) : '$' + n.toFixed( Math.min( 18, 3 - Math.floor( Math.log10( n ) ) ) ).replace( /0+$/, '' ) );
const age = ( at ) => { if ( ! at ) { return null; } const d = ( Date.now() - at ) / 864e5; return d < 1 ? Math.max( 1, Math.round( d * 24 ) ) + 'h' : d < 60 ? Math.round( d ) + 'd' : d < 365 ? Math.round( d / 30 ) + 'mo' : ( d / 365 ).toFixed( 1 ) + 'y'; };

function message( root, text, state ) {
	const m = root.querySelector( '.csc-scan__msg' );
	m.textContent = text || '';
	m.className = 'csc-scan__msg' + ( state ? ' is-' + state : '' );
}

function render( root, r, explorer ) {
	const box = root.querySelector( '.csc-scan__result' );
	const section = ( title, node ) => box.append( el( 'div', 'csc-scan__section-h', title ), node );
	box.replaceChildren();
	box.hidden = false;
	root.className = root.className.replace( / csc-scan--\w+/g, '' ) + ' csc-scan--' + MOD[ r.level ];

	const gauge = el( 'div', 'csc-scan__gauge', el( 'div', 'csc-scan__gauge-num', el( 'span', 'csc-scan__gauge-val', r.score ), el( 'span', 'csc-scan__gauge-max', '/100' ) ) );
	gauge.style.setProperty( '--csc-pct', r.score );
	gauge.style.setProperty( '--csc-ring', RING[ r.level ] );
	gauge.setAttribute( 'role', 'img' );
	gauge.setAttribute( 'aria-label', t( 'score', 'Safety score' ) + ' ' + r.score + '/100' );
	box.append(
		el( 'div', 'csc-scan__hero',
			el( 'div', 'csc-scan__id', el( 'div', 'csc-scan__name', r.token.name || r.token.symbol || '?' ), el( 'div', 'csc-scan__subline', el( 'span', 'csc-scan__ticker', '$' + ( r.token.symbol || '?' ) ), el( 'span', 'csc-scan__chip', r.chainName ) ) ),
			el( 'div', 'csc-scan__gaugewrap', gauge, el( 'div', 'csc-scan__verdict-label', r.verdict ) )
		),
		el( 'div', 'csc-scan__meta', t( 'coverage', '%d%% of checks answered' ).replace( '%d', r.coverage ).replace( '%%', '%' ) ),
		el( 'div', 'csc-scan__notice', r.story )
	);

	const list = el( 'div', 'csc-scan__checks' );
	const row = ( c ) => {
		const body = el( 'div', 'csc-scan__check-body', el( 'div', 'csc-scan__check-l', c.title ), c.detail ? el( 'div', 'csc-scan__check-d2', c.detail ) : null );
		if ( c.tx ) { body.append( link( explorer.tx + c.tx, t( 'proof', 'View transaction' ), 'csc-scan__check-d2' ) ); }
		return el( 'div', 'csc-scan__check', el( 'span', 'csc-scan__ico csc-scan__ico--' + ICON[ c.status ][ 0 ], ICON[ c.status ][ 1 ] ), body );
	};
	r.reasons.forEach( ( c ) => list.append( row( c ) ) );
	if ( ! r.reasons.length ) { list.append( row( { status: 'pass', title: t( 'noFindings', 'No known risk pattern was found. That is not a guarantee.' ) } ) ); }
	section( t( 'findings', 'Findings' ), list );

	const found = r.patterns.filter( ( p ) => p.status === 'detected' || p.status === 'signs' );
	const patterns = el( 'div', 'csc-scan__checks' );
	found.forEach( ( p ) => patterns.append( row( { status: p.status === 'detected' ? 'fail' : 'warn', title: p.name, detail: p.evidence.slice( 0, 3 ).join( '. ' ) + '.' } ) ) );
	if ( ! found.length ) { patterns.append( row( { status: 'pass', title: t( 'noPatterns', 'None of the known scam patterns was detected.' ) } ) ); }
	section( t( 'patterns', 'Scam patterns' ), patterns );

	const bot = r.stats.bot;
	const bots = el( 'div', 'csc-scan__checks' );
	const botRows = r.checks.filter( ( c ) => ( c.cat === 'bots' || c.cat === 'trades' ) && c.status !== 'unknown' );
	if ( bot.share !== null ) { bots.append( row( { status: 'info', title: t( 'botShare', 'Automated trades: about %d%%' ).replace( '%d', Math.round( bot.share * 100 ) ).replace( '%%', '%' ) } ) ); }
	botRows.filter( ( c ) => c.status !== 'pass' && c.id !== 'share' ).forEach( ( c ) => bots.append( row( c ) ) );
	if ( ! bots.childElementCount ) { bots.append( row( botRows.length ? { status: 'pass', title: t( 'noBots', 'No unusual bot activity found.' ) } : { status: 'unknown', title: t( 'botsUnknown', 'Trade data is unavailable right now.' ) } ) ); }
	section( t( 'bots', 'Bot activity' ), bots );

	const bars = el( 'div', 'csc-scan__bars' );
	r.breakdown.forEach( ( b ) => {
		const p = b.pct === null ? 0 : b.pct;
		const fill = el( 'span', 'csc-scan__bar-fill csc-scan__bar-fill--' + ( p >= 65 ? 'good' : p >= 35 ? 'warn' : 'danger' ) );
		fill.style.width = p + '%';
		bars.append( el( 'div', 'csc-scan__bar-row', el( 'span', 'csc-scan__bar-label', b.label ), el( 'span', 'csc-scan__bar-track', fill ), el( 'span', 'csc-scan__bar-num', b.pct === null ? '?' : p ) ) );
	} );
	section( t( 'breakdown', 'Score breakdown' ), bars );

	const grid = el( 'div', 'csc-scan__market' );
	[ [ 'price', 'Price', price( r.token.price ) ], [ 'liquidity', 'Liquidity', usd( r.stats.liq ) ], [ 'mcap', 'Market cap', usd( r.token.mcap === null ? r.token.fdv : r.token.mcap ) ], [ 'vol', '24h volume', usd( r.token.volume24 ) ], [ 'holders', 'Holders', r.stats.holderCount === null ? null : r.stats.holderCount.toLocaleString() ], [ 'age', 'Pair age', age( r.token.createdAt ) ] ]
		.filter( ( x ) => x[ 2 ] ).forEach( ( [ k, f, v ] ) => grid.append( el( 'div', 'csc-scan__stat', el( 'div', 'csc-scan__stat-l', t( k, f ) ), el( 'div', 'csc-scan__stat-v', v ) ) ) );
	section( t( 'market', 'Market' ), grid );

	const links = el( 'div', 'csc-scan__links', link( 'https://dexscreener.com/' + r.chain + '/' + r.address, 'DexScreener', 'csc-scan__link' ), link( explorer.token + r.address, t( 'explorer', 'Explorer' ), 'csc-scan__link' ) );
	if ( r.creator ) { links.append( link( explorer.address + r.creator.wallet, t( 'creator', 'Creator wallet' ), 'csc-scan__link' ) ); }
	links.append( link( 'https://finland93.github.io/ChainLens/?token=' + r.address + '&chain=' + r.chain, 'ChainLens', 'csc-scan__link' ) );
	box.append( links );
}

async function run( root, chain ) {
	if ( root.dataset.busy ) { return; }
	const input = root.querySelector( '.csc-scan__input' );
	const button = root.querySelector( '.csc-scan__btn' );
	const address = input.value.trim();
	if ( ! address ) { message( root, t( 'enterAddr', 'Please paste a token contract address.' ), 'error' ); input.focus(); return; }
	root.dataset.busy = '1';
	button.disabled = true;
	message( root, t( 'scanning', 'Scanning…' ), 'loading' );
	try {
		const { scan, getChain } = await loadEngine();
		const r = await scan( address, { chain } );
		render( root, r, getChain( r.chain ).explorer );
		message( root, '' );
	} catch ( e ) {
		root.querySelector( '.csc-scan__result' ).hidden = true;
		message( root, e.code ? e.message : t( 'failed', 'Could not complete the scan. Check the address and try again.' ), 'error' );
		if ( ! e.code ) { window.console.error( e ); }
	} finally {
		button.disabled = false;
		delete root.dataset.busy;
	}
}

const init = () => document.querySelectorAll( '.csc-scan' ).forEach( ( root, i ) => {
	const input = root.querySelector( '.csc-scan__input' );
	root.querySelector( '.csc-scan__form' ).addEventListener( 'submit', ( e ) => { e.preventDefault(); run( root ); } );
	if ( i === 0 ) {
		window.cscScan = ( address, chain ) => { input.value = address; root.scrollIntoView( { behavior: 'smooth', block: 'start' } ); run( root, chain ); return true; };
	}
	if ( root.dataset.token ) { input.value = root.dataset.token; run( root ); }
} );
if ( document.readyState === 'loading' ) { document.addEventListener( 'DOMContentLoaded', init ); } else { init(); }
}() );
