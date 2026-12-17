<?php
/**
 * Central configuration for CryptoStack ChainLens.
 *
 * @package CryptoStack_ChainLens
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Chain choices for the selector / settings ('' = Auto-detect).
 *
 * @return array<string,string>
 */
function csc_supported_chains() {
	$out = array( '' => __( 'Auto-detect', 'cryptostack-chainlens' ) );
	foreach ( csc_chains() as $slug => $chain ) {
		$out[ $slug ] = $chain['label'];
	}
	return $out;
}

/**
 * Default plugin settings.
 *
 * @return array
 */
function csc_default_settings() {
	return array(
		'default_chain' => '', // '' = Auto-detect (feed default tab).
		'theme'         => 'dark', // dark | light | auto.
	);
}

