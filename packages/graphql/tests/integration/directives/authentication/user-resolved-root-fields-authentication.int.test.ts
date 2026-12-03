/*
 * Copyright (c) "Neo4j"
 * Neo4j Sweden AB [http://neo4j.com]
 */

import { createBearerToken } from "../../../utils/create-bearer-token";
import { TestHelper } from "../../../utils/tests-helper";

describe("@authentication on root fields with user-defined resolvers", () => {
    const testHelper = new TestHelper();
    const secret = "secret";

    const queryFields = ["first", "second", "third", "fourth"] as const;
    const mutationFields = ["doFirst", "doSecond", "doThird", "doFourth"] as const;

    const resolvers = {
        Query: Object.fromEntries(queryFields.map((field) => [field, () => `${field} result`])),
        Mutation: Object.fromEntries(mutationFields.map((field) => [field, () => `${field} result`])),
    };

    afterEach(async () => {
        await testHelper.close();
    });

    describe("field definition", () => {
        beforeEach(async () => {
            const typeDefs = /* GraphQL */ `
                type Query {
                    first: String @authentication
                    second: String @authentication
                    third: String @authentication
                    fourth: String @authentication
                    public: String
                }

                type Mutation {
                    doFirst: String @authentication
                    doSecond: String @authentication
                    doThird: String @authentication
                    doFourth: String @authentication
                    doPublic: String
                }
            `;

            await testHelper.initNeo4jGraphQL({
                typeDefs,
                resolvers: {
                    Query: { ...resolvers.Query, public: () => "public result" },
                    Mutation: { ...resolvers.Mutation, doPublic: () => "doPublic result" },
                },
                features: {
                    authorization: {
                        key: secret,
                    },
                },
            });
        });

        test.each(queryFields)("should throw if not authenticated on Query.%s", async (field) => {
            const gqlResult = await testHelper.executeGraphQL(`query { ${field} }`);

            expect(gqlResult.errors?.map((e) => e.message)).toEqual(["Unauthenticated"]);
            expect(gqlResult.data).toEqual({ [field]: null });
        });

        test.each(queryFields)("should not throw if authenticated on Query.%s", async (field) => {
            const token = createBearerToken(secret);

            const gqlResult = await testHelper.executeGraphQLWithToken(`query { ${field} }`, token);

            expect(gqlResult.errors).toBeUndefined();
            expect(gqlResult.data).toEqual({ [field]: `${field} result` });
        });

        test.each(mutationFields)("should throw if not authenticated on Mutation.%s", async (field) => {
            const gqlResult = await testHelper.executeGraphQL(`mutation { ${field} }`);

            expect(gqlResult.errors?.map((e) => e.message)).toEqual(["Unauthenticated"]);
            expect(gqlResult.data).toEqual({ [field]: null });
        });

        test.each(mutationFields)("should not throw if authenticated on Mutation.%s", async (field) => {
            const token = createBearerToken(secret);

            const gqlResult = await testHelper.executeGraphQLWithToken(`mutation { ${field} }`, token);

            expect(gqlResult.errors).toBeUndefined();
            expect(gqlResult.data).toEqual({ [field]: `${field} result` });
        });

        test("should not throw if not authenticated on fields without @authentication", async () => {
            const queryResult = await testHelper.executeGraphQL(`query { public }`);
            const mutationResult = await testHelper.executeGraphQL(`mutation { doPublic }`);

            expect(queryResult.errors).toBeUndefined();
            expect(queryResult.data).toEqual({ public: "public result" });
            expect(mutationResult.errors).toBeUndefined();
            expect(mutationResult.data).toEqual({ doPublic: "doPublic result" });
        });
    });

    describe("schema definition", () => {
        beforeEach(async () => {
            const typeDefs = /* GraphQL */ `
                type Query {
                    first: String
                    second: String
                    third: String
                    fourth: String
                }

                type Mutation {
                    doFirst: String
                    doSecond: String
                    doThird: String
                    doFourth: String
                }

                extend schema @authentication
            `;

            await testHelper.initNeo4jGraphQL({
                typeDefs,
                resolvers,
                features: {
                    authorization: {
                        key: secret,
                    },
                },
            });
        });

        test.each(queryFields)("should throw if not authenticated on Query.%s", async (field) => {
            const gqlResult = await testHelper.executeGraphQL(`query { ${field} }`);

            expect(gqlResult.errors?.map((e) => e.message)).toEqual(["Unauthenticated"]);
            expect(gqlResult.data).toEqual({ [field]: null });
        });

        test.each(queryFields)("should not throw if authenticated on Query.%s", async (field) => {
            const token = createBearerToken(secret);

            const gqlResult = await testHelper.executeGraphQLWithToken(`query { ${field} }`, token);

            expect(gqlResult.errors).toBeUndefined();
            expect(gqlResult.data).toEqual({ [field]: `${field} result` });
        });

        test.each(mutationFields)("should throw if not authenticated on Mutation.%s", async (field) => {
            const gqlResult = await testHelper.executeGraphQL(`mutation { ${field} }`);

            expect(gqlResult.errors?.map((e) => e.message)).toEqual(["Unauthenticated"]);
            expect(gqlResult.data).toEqual({ [field]: null });
        });

        test.each(mutationFields)("should not throw if authenticated on Mutation.%s", async (field) => {
            const token = createBearerToken(secret);

            const gqlResult = await testHelper.executeGraphQLWithToken(`mutation { ${field} }`, token);

            expect(gqlResult.errors).toBeUndefined();
            expect(gqlResult.data).toEqual({ [field]: `${field} result` });
        });
    });
});
