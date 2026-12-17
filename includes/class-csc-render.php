<?php
/**
 * Frontend rendering: shortcodes, blocks, and asset loading.
 *
 * The scanner imports the bundled ChainLens engine in the visitor's browser and renders its result in this
 * plugin's own UI. The new-tokens feed is a separate widget backed by a server-side REST endpoint.
 * Nothing from the ChainLens website is embedded and there is no iframe.
 *
 * @package CryptoStack_ChainLens
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class CSC_Render
 */
class CSC_Render {

	/**
	 * Singleton.
	 *
	 * @var CSC_Render|null
	 */
	private static $instance = null;

	/**
	 * Get instance.
	 *
	 * @return CSC_Render
	 */
	public static function instance() {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	/**
	 * Hooks.
	 */
	private function __construct() {
		add_shortcode( 'chainlens', array( $this, 'scanner_shortcode' ) );
		add_shortcode( 'cryptostack_chainlens', array( $this, 'scanner_shortcode' ) );
		add_shortcode( 'chainlens_feed', array( $this, 'feed_shortcode' ) );
		add_action( 'init', array( $this, 'register_blocks' ) );
		add_action( 'wp_enqueue_scripts', array( $this, 'register_assets' ) );
	}

	/**
	 * Register styles and the engine + widget scripts.
	 *
	 * Dependency chain guarantees load order: chains -> api -> analysis -> scanner-ui -> app,
	 * so the Render/Feed stubs and the Analysis.totalScore wrapper are installed before the
	 * engine runs.
	 *
	 * @return void
	 */
	public function register_assets() {
		wp_register_style( 'csc-chainlens', CSC_URL . 'assets/css/scanner.css', array(), CSC_VERSION );

		// The engine is a set of readable ES modules. A site-relative path keeps the import same-origin, also when
		// assets are served from a CDN or the page is opened with another host name (www / non-www).
		wp_register_script( 'csc-scanner-ui', CSC_URL . 'assets/js/scanner-ui.js', array(), CSC_VERSION, true );

		wp_localize_script(
			'csc-scanner-ui',
			'CSC_SCAN',
			array(
				'engine' => wp_make_link_relative( CSC_URL . 'engine/' . CSC_ENGINE_VERSION . '/scan.js' ),
				'i18n'   => array(
					'scanning'     => __( 'Scanning…', 'cryptostack-chainlens' ),
					'enterAddr'    => __( 'Please paste a token contract address.', 'cryptostack-chainlens' ),
					'failed'       => __( 'Could not complete the scan. Check the address and try again.', 'cryptostack-chainlens' ),
					'score'        => __( 'Safety score', 'cryptostack-chainlens' ),
					/* translators: %d: percentage of checks that could be completed. */
					'coverage'     => __( '%d%% of checks answered', 'cryptostack-chainlens' ),
					'creator'      => __( 'Creator wallet', 'cryptostack-chainlens' ),
					'proof'        => __( 'View transaction', 'cryptostack-chainlens' ),
					'noFindings'   => __( 'No known risk pattern was found. That is not a guarantee.', 'cryptostack-chainlens' ),
					'breakdown'    => __( 'Score breakdown', 'cryptostack-chainlens' ),
					'market'       => __( 'Market', 'cryptostack-chainlens' ),
					'findings'     => __( 'Findings', 'cryptostack-chainlens' ),
					'patterns'     => __( 'Scam patterns', 'cryptostack-chainlens' ),
					'noPatterns'   => __( 'None of the known scam patterns was detected.', 'cryptostack-chainlens' ),
					'bots'         => __( 'Bot activity', 'cryptostack-chainlens' ),
					/* translators: %d: estimated percentage of automated trades. */
					'botShare'     => __( 'Automated trades: about %d%%', 'cryptostack-chainlens' ),
					'noBots'       => __( 'No unusual bot activity found.', 'cryptostack-chainlens' ),
					'botsUnknown'  => __( 'Trade data is unavailable right now.', 'cryptostack-chainlens' ),
					'price'        => __( 'Price', 'cryptostack-chainlens' ),
					'liquidity'    => __( 'Liquidity', 'cryptostack-chainlens' ),
					'mcap'         => __( 'Market cap', 'cryptostack-chainlens' ),
					'vol'          => __( '24h volume', 'cryptostack-chainlens' ),
					'holders'      => __( 'Holders', 'cryptostack-chainlens' ),
					'age'          => __( 'Pair age', 'cryptostack-chainlens' ),
					'explorer'     => __( 'Explorer', 'cryptostack-chainlens' ),
				),
			)
		);

		// Feed widget.
		wp_register_script( 'csc-feed-ui', CSC_URL . 'assets/js/feed-ui.js', array(), CSC_VERSION, true );
		wp_localize_script(
			'csc-feed-ui',
			'CSC_FEED',
			array(
				'rest'  => esc_url_raw( rest_url( 'cryptostack-chainlens/v1/feed' ) ),
				'nonce' => wp_create_nonce( 'wp_rest' ),
				'i18n'  => array(
					'loading' => __( 'Loading…', 'cryptostack-chainlens' ),
					'empty'   => __( 'No new tokens right now.', 'cryptostack-chainlens' ),
					'failed'  => __( 'Could not load new tokens.', 'cryptostack-chainlens' ),
					'scan'    => __( 'Scan', 'cryptostack-chainlens' ),
				),
			)
		);
	}

	/* --------------------------------------------------------------------- */
	/* Scanner                                                               */
	/* --------------------------------------------------------------------- */

	/**
	 * Resolve a theme value, falling back to the saved setting.
	 *
	 * @param string $theme Requested theme or ''.
	 * @return string dark|light|auto.
	 */
	private function resolve_theme( $theme ) {
		$theme = sanitize_key( (string) $theme );
		if ( in_array( $theme, array( 'dark', 'light', 'auto' ), true ) ) {
			return $theme;
		}
		$s = CSC_Settings::get();
		return in_array( $s['theme'], array( 'dark', 'light', 'auto' ), true ) ? $s['theme'] : 'dark';
	}

	/**
	 * Render the scanner widget.
	 *
	 * @param array $args token (optional preloaded address).
	 * @return string
	 */
	public function render_scanner( $args = array() ) {
		$args  = wp_parse_args( $args, array( 'token' => '', 'theme' => '' ) );
		$token = preg_replace( '/[^A-Za-z0-9]/', '', (string) $args['token'] );
		$theme = $this->resolve_theme( $args['theme'] );

		wp_enqueue_style( 'csc-chainlens' );
		wp_enqueue_script( 'csc-scanner-ui' );

		ob_start();
		?>
		<div class="csc-scan csc-theme-<?php echo esc_attr( $theme ); ?>" data-theme="<?php echo esc_attr( $theme ); ?>" data-token="<?php echo esc_attr( $token ); ?>">
			<div class="csc-scan__head">
				<span class="csc-scan__logo" aria-hidden="true">&#9672;</span>
				<div class="csc-scan__titles">
					<strong><?php echo esc_html__( 'Token Safety Scanner', 'cryptostack-chainlens' ); ?></strong>
					<span><?php echo esc_html__( 'Paste any token address for an instant risk report', 'cryptostack-chainlens' ); ?></span>
				</div>
			</div>

			<form class="csc-scan__form" novalidate>
				<input type="text" class="csc-scan__input" autocomplete="off" autocapitalize="off" spellcheck="false"
					placeholder="<?php echo esc_attr__( 'Paste token contract address…', 'cryptostack-chainlens' ); ?>" />
				<button type="submit" class="csc-scan__btn"><?php echo esc_html__( 'Scan', 'cryptostack-chainlens' ); ?></button>
			</form>

			<div class="csc-scan__msg" role="status" aria-live="polite"></div>
			<div class="csc-scan__result" hidden></div>

			<div class="csc-scan__foot">
				<?php echo esc_html__( 'Automated analysis, not financial advice. Always do your own research.', 'cryptostack-chainlens' ); ?>
			</div>
		</div>
		<?php
		return (string) ob_get_clean();
	}

	/**
	 * Scanner shortcode.
	 *
	 * @param array $atts Attributes.
	 * @return string
	 */
	public function scanner_shortcode( $atts ) {
		$atts = shortcode_atts( array( 'token' => '', 'theme' => '' ), $atts, 'chainlens' );
		return $this->render_scanner( $atts );
	}

	/* --------------------------------------------------------------------- */
	/* Feed                                                                  */
	/* --------------------------------------------------------------------- */

	/**
	 * Render the new-tokens feed widget.
	 *
	 * @param array $args chain (default tab).
	 * @return string
	 */
	public function render_feed( $args = array() ) {
		$s     = CSC_Settings::get();
		$args  = wp_parse_args( $args, array( 'chain' => $s['default_chain'], 'theme' => '' ) );
		$chain = sanitize_key( (string) $args['chain'] );
		if ( ! array_key_exists( $chain, csc_chains() ) ) {
			$chain = 'ethereum';
		}
		$theme = $this->resolve_theme( $args['theme'] );

		wp_enqueue_style( 'csc-chainlens' );
		wp_enqueue_script( 'csc-feed-ui' );

		$tabs = wp_list_pluck( csc_chains(), 'short' );

		ob_start();
		?>
		<div class="csc-feed csc-theme-<?php echo esc_attr( $theme ); ?>" data-theme="<?php echo esc_attr( $theme ); ?>" data-chain="<?php echo esc_attr( $chain ); ?>">
			<div class="csc-feed__head">
				<span class="csc-feed__logo" aria-hidden="true">&#9670;</span>
				<span class="csc-feed__title"><?php echo esc_html__( 'New tokens', 'cryptostack-chainlens' ); ?></span>
				<button type="button" class="csc-feed__refresh" aria-label="<?php echo esc_attr__( 'Refresh', 'cryptostack-chainlens' ); ?>">&#8635;</button>
			</div>
			<div class="csc-feed__tabs">
				<?php foreach ( $tabs as $slug => $label ) : ?>
					<button type="button" class="csc-feed__tab<?php echo ( $slug === $chain ) ? ' is-active' : ''; ?>" data-chain="<?php echo esc_attr( $slug ); ?>"><?php echo esc_html( $label ); ?></button>
				<?php endforeach; ?>
			</div>
			<div class="csc-feed__list"></div>
		</div>
		<?php
		return (string) ob_get_clean();
	}

	/**
	 * Feed shortcode.
	 *
	 * @param array $atts Attributes.
	 * @return string
	 */
	public function feed_shortcode( $atts ) {
		$atts = shortcode_atts( array( 'chain' => '', 'theme' => '' ), $atts, 'chainlens_feed' );
		return $this->render_feed( $atts );
	}

	/* --------------------------------------------------------------------- */
	/* Blocks                                                                */
	/* --------------------------------------------------------------------- */

	/**
	 * Register both blocks.
	 *
	 * @return void
	 */
	public function register_blocks() {
		if ( ! function_exists( 'register_block_type' ) ) {
			return;
		}

		wp_register_script(
			'csc-block',
			CSC_URL . 'blocks/chainlens/index.js',
			array( 'wp-blocks', 'wp-element', 'wp-block-editor', 'wp-components', 'wp-i18n' ),
			CSC_VERSION,
			true
		);
		wp_register_script(
			'csc-feed-block',
			CSC_URL . 'blocks/feed/index.js',
			array( 'wp-blocks', 'wp-element', 'wp-block-editor', 'wp-components', 'wp-i18n' ),
			CSC_VERSION,
			true
		);
		$choices = array();
		foreach ( csc_chains() as $slug => $chain ) {
			$choices[] = array(
				'label' => $chain['label'],
				'value' => $slug,
			);
		}
		wp_localize_script( 'csc-feed-block', 'CSC_CHAINS', $choices );
		if ( function_exists( 'wp_set_script_translations' ) ) {
			wp_set_script_translations( 'csc-block', 'cryptostack-chainlens' );
			wp_set_script_translations( 'csc-feed-block', 'cryptostack-chainlens' );
		}

		register_block_type(
			CSC_DIR . 'blocks/chainlens',
			array( 'render_callback' => array( $this, 'render_scanner_block' ) )
		);
		register_block_type(
			CSC_DIR . 'blocks/feed',
			array( 'render_callback' => array( $this, 'render_feed_block' ) )
		);
	}

	/**
	 * Scanner block render callback.
	 *
	 * @param array $attributes Attributes.
	 * @return string
	 */
	public function render_scanner_block( $attributes ) {
		$attributes = is_array( $attributes ) ? $attributes : array();
		$args       = array();
		if ( isset( $attributes['token'] ) ) {
			$args['token'] = $attributes['token'];
		}
		if ( isset( $attributes['theme'] ) ) {
			$args['theme'] = $attributes['theme'];
		}
		return $this->render_scanner( $args );
	}

	/**
	 * Feed block render callback.
	 *
	 * @param array $attributes Attributes.
	 * @return string
	 */
	public function render_feed_block( $attributes ) {
		$attributes = is_array( $attributes ) ? $attributes : array();
		$args       = array();
		if ( isset( $attributes['chain'] ) ) {
			$args['chain'] = $attributes['chain'];
		}
		if ( isset( $attributes['theme'] ) ) {
			$args['theme'] = $attributes['theme'];
		}
		return $this->render_feed( $args );
	}
}
