/*
 * Copyright (c) "Neo4j"
 * Neo4j Sweden AB [http://neo4j.com]
 */

import neo4j from "neo4j-driver";
import { GraphQLDateTime } from "./DateTime";

describe("DateTime Scalar", () => {
    describe("serialize", () => {
        test("should serialize an ISO string with an offset", () => {
            expect(GraphQLDateTime.serialize("2020-06-01T12:30:00.123+02:00")).toBe("2020-06-01T10:30:00.123Z");
        });

        test("should serialize an ISO string with a time zone id", () => {
            expect(GraphQLDateTime.serialize("2020-06-01T12:30:00+01:00[Europe/London]")).toBe(
                "2020-06-01T11:30:00.000Z"
            );
        });

        test("should serialize a driver DateTime with an offset", () => {
            const value = new neo4j.types.DateTime(2020, 6, 1, 12, 30, 0, 123000000, 7200);
            expect(GraphQLDateTime.serialize(value)).toBe("2020-06-01T10:30:00.123Z");
        });

        test("should serialize a driver DateTime in UTC", () => {
            const value = new neo4j.types.DateTime(2020, 6, 1, 12, 30, 0, 0, 0);
            expect(GraphQLDateTime.serialize(value)).toBe("2020-06-01T12:30:00.000Z");
        });

        test("should serialize a driver DateTime with a time zone id and offset", () => {
            const value = new neo4j.types.DateTime(2020, 6, 1, 12, 30, 0, 0, 3600, "Europe/London");
            expect(GraphQLDateTime.serialize(value)).toBe("2020-06-01T11:30:00.000Z");
        });

        test("should throw on a non temporal value", () => {
            expect(() => GraphQLDateTime.serialize(123)).toThrow("DateTime cannot represent value: 123");
        });
    });
});
