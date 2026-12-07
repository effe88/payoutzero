/**
 * PayoutZero — Authentic Multi-Platform Sample CSV Fixtures (2026 Q4)
 * Uses exact official column schemas from Etsy, Shopify, Amazon Seller Central, and Stripe.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PayoutZeroSamples = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ETSY_CSV = [
    'Date,Type,Title,Info,Currency,Amount,Fees & Taxes,Net,Tax Details',
    '"November 28, 2026",Sale,Payment for Order #3491820411,"Order #3491820411",USD,$148.00,-$4.69,$143.31,--',
    '"November 28, 2026",Fee,Transaction fee: Handmade Ceramic Lamp,"Order #3491820411",USD,--,-$8.45,-$8.45,--',
    '"November 28, 2026",Fee,Transaction fee: Shipping,"Order #3491820411",USD,--,-$1.17,-$1.17,--',
    '"November 28, 2026",Shipping,USPS Priority Mail Shipping Label,"Label #98123",USD,--,-$11.40,-$11.40,--',
    '"November 25, 2026",Sale,Payment for Order #3491798820,"Order #3491798820",USD,$224.50,-$6.99,$217.51,--',
    '"November 25, 2026",Fee,Transaction fee: Walnut Desk Shelf,"Order #3491798820",USD,--,-$14.59,-$14.59,--',
    '"November 25, 2026",Marketing,Etsy Ads click charges,"Campaign Nov 2026",USD,--,-$34.20,-$34.20,--',
    '"November 22, 2026",Fee,Offsite Ads fee,"Order #3491798820 (12%)",USD,--,-$26.94,-$26.94,--',
    '"November 19, 2026",Refund,Refund for Order #3491700112,"Partial return",USD,-$45.00,$2.93,-$42.07,--',
    '"November 18, 2026",Fee,Listing fee (14 items renewed),"Shop listings",USD,--,-$2.80,-$2.80,--',
    '"November 15, 2026",Sale,Payment for Order #3491644091,"Order #3491644091",USD,$310.00,-$9.55,$300.45,--',
    '"November 15, 2026",Fee,Transaction fee: Oak Monitor Stand,"Order #3491644091",USD,--,-$20.15,-$20.15,--',
    '"November 15, 2026",Shipping,UPS Ground Label,"Label #98014",USD,--,-$18.60,-$18.60,--',
    '"November 30, 2026",Deposit,"$480.90 sent to your bank account","Checking ****4421",USD,$480.90,--,--,--',
    '"October 29, 2026",Sale,Payment for Order #3489012200,"Order #3489012200",USD,$412.00,-$12.61,$399.39,--',
    '"October 29, 2026",Fee,Transaction fee: Brass Lamp Set,"Order #3489012200",USD,--,-$26.78,-$26.78,--',
    '"October 29, 2026",Marketing,Etsy Ads click charges,"Campaign Oct 2026",USD,--,-$29.50,-$29.50,--',
    '"October 29, 2026",Shipping,USPS Ground Advantage Label,"Label #97511",USD,--,-$14.80,-$14.80,--',
    '"October 31, 2026",Deposit,"$328.31 sent to your bank account","Checking ****4421",USD,$328.31,--,--,--'
  ].join('\n');

  const SHOPIFY_CSV = [
    'Transaction Date,Type,Order,Card Brand,Card Source,Payout Status,Payout Date,Available On,Amount,Fee,Net,Checkout,Payment Method Name,Presentment Amount,Presentment Currency,Currency,Payout ID',
    '2026-11-26 14:12:08 -0500,charge,#4081,Visa,credit,paid,2026-11-29,2026-11-29,389.00,11.58,377.42,chk_101,shopify_payments,389.00,USD,USD,PO-88201',
    '2026-11-26 18:45:11 -0500,charge,#4082,Mastercard,debit,paid,2026-11-29,2026-11-29,245.50,7.42,238.08,chk_102,shopify_payments,245.50,USD,USD,PO-88201',
    '2026-11-27 09:05:33 -0500,refund,#4075,Visa,credit,paid,2026-11-29,2026-11-29,-84.00,0.00,-84.00,chk_099,shopify_payments,-84.00,USD,USD,PO-88201',
    '2026-11-28 11:20:00 -0500,charge,#4083,Amex,credit,paid,2026-11-29,2026-11-29,512.00,18.22,493.78,chk_103,shopify_payments,512.00,USD,USD,PO-88201',
    '2026-11-29 06:00:00 -0500,payout,, , ,paid,2026-11-29,2026-11-29,-1025.28,0.00,-1025.28,,shopify_payments,-1025.28,USD,USD,PO-88201',
    '2026-10-21 15:10:02 -0500,charge,#4044,Visa,credit,paid,2026-10-24,2026-10-24,640.00,18.86,621.14,chk_081,shopify_payments,640.00,USD,USD,PO-87910',
    '2026-10-22 10:04:19 -0500,adjustment,#4039,Visa,credit,paid,2026-10-24,2026-10-24,-15.00,0.00,-15.00,chk_077,shopify_payments,-15.00,USD,USD,PO-87910',
    '2026-10-24 06:00:00 -0500,payout,,,,paid,2026-10-24,2026-10-24,-606.14,0.00,-606.14,,shopify_payments,-606.14,USD,USD,PO-87910'
  ].join('\n');

  // Authentic Amazon Seller Central Date Range Transaction CSV WITH 7-row preamble!
  const AMAZON_CSV = [
    '"Includes Amazon Marketplace, Fulfillment by Amazon (FBA), and Amazon Webstore transactions"',
    '"All amounts in USD, unless specified"',
    '"Definitions:"',
    '"Sales tax collected: Includes product sales tax and shipping tax"',
    '"Marketplace withheld tax: Remitted directly by Amazon under facilitator laws"',
    '"Selling fees: Referral and variable closing fees"',
    '"FBA fees: Order handling, pick & pack, and weight handling"',
    '"date/time","settlement id","type","order id","sku","description","quantity","marketplace","fulfillment","order city","order state","order postal","tax collection model","product sales","product sales tax","shipping credits","shipping credits tax","gift wrap credits","giftwrap credits tax","promotional rebates","promotional rebates tax","marketplace withheld tax","selling fees","fba fees","other transaction fees","other","total"',
    '"Nov 24, 2026 8:14:22 AM PST","2198441021","Order","114-9821044-2281911","SKU-DESK-01","Walnut Desk Organizer","2","amazon.com","Amazon","Austin","TX","78701","MarketplaceFacilitator","159.98","13.20","0.00","0.00","0.00","0.00","-10.00","0.00","-13.20","-22.50","-14.84","0.00","0.00","112.64"',
    '"Nov 25, 2026 2:31:09 PM PST","2198441021","Order","114-9824510-7741209","SKU-LAMP-02","Minimalist Brass Lamp","1","amazon.com","Amazon","Seattle","WA","98101","MarketplaceFacilitator","129.00","12.90","6.99","0.70","0.00","0.00","0.00","0.00","-13.60","-19.35","-9.42","0.00","0.00","107.22"',
    '"Nov 26, 2026 5:02:44 PM PST","2198441021","Refund","114-9810021-5521004","SKU-DESK-01","Walnut Desk Organizer","1","amazon.com","Amazon","Denver","CO","80202","MarketplaceFacilitator","-79.99","-6.40","0.00","0.00","0.00","0.00","0.00","0.00","6.40","9.60","0.00","0.00","0.00","-70.39"',
    '"Nov 28, 2026 11:59:00 PM PST","2198441021","Service Fee","","","Cost of Advertising (Sponsored Products)","0","amazon.com","","","","","","0.00","0.00","0.00","0.00","0.00","0.00","0.00","0.00","0.00","0.00","0.00","0.00","-42.50","-42.50"',
    '"Nov 30, 2026 12:00:00 AM PST","2198441021","Transfer","","","","0","amazon.com","","","","","","0.00","0.00","0.00","0.00","0.00","0.00","0.00","0.00","0.00","0.00","0.00","0.00","-106.97","-106.97"'
  ].join('\n');

  const STRIPE_CSV = [
    'id,Type,Created (UTC),Available On (UTC),Currency,Amount,Fee,Net,Reporting Category,Description',
    'txn_3Q901,charge,2026-11-12 10:15,2026-11-14 00:00,usd,299.00,8.97,290.03,charge,Direct Storefront Pro Bundle',
    'txn_3Q902,charge,2026-11-18 16:40,2026-11-20 00:00,usd,490.00,14.51,475.49,charge,Wholesale Studio Pack',
    'txn_3Q903,refund,2026-11-21 09:12,2026-11-21 09:12,usd,-99.00,0.00,-99.00,refund,Partial refund Order #S-209',
    'txn_3Q904,payout,2026-11-25 07:00,2026-11-25 07:00,usd,-666.52,0.00,-666.52,payout,STRIPE PAYOUT'
  ].join('\n');

  return {
    SAMPLE_BUNDLE: [
      { name: 'etsy_statement_2026_q4.csv', content: ETSY_CSV },
      { name: 'shopify_payouts_2026_q4.csv', content: SHOPIFY_CSV },
      { name: 'amazon_daterange_2026_nov.csv', content: AMAZON_CSV },
      { name: 'stripe_balance_2026_nov.csv', content: STRIPE_CSV }
    ]
  };
});
